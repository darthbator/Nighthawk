"""Cuts the painting into layered, inpainted plates for the three.js scene.

usage: python tools/build_layers.py <lama_fp32.onnx>   (see common.py for requirements)
"""
from common import *

manifest = {'w': W, 'h': H, 'px': PX, 'py': PY, 'layers': {}}
from concurrent.futures import ThreadPoolExecutor
pool = ThreadPoolExecutor(4); jobs = []
def save(name, rgb, a=None, box=None):
    """box in painting coords; a None => opaque"""
    if box is None: box = (0, 0, rgb.shape[1], rgb.shape[0])
    x0, y0, x1, y1 = box; c = rgb[y0:y1, x0:x1]
    if a is not None:
        aa = a[y0:y1, x0:x1]; c = np.dstack([bleed(c, aa), aa * 255])
    im = Image.fromarray(np.round(np.clip(c, 0, 255)).astype(np.uint8))
    jobs.append(pool.submit(im.save, f'{OUT}/{name}.webp', lossless=True, quality=40, exact=True))
    ext = rgb.shape[1] == CW
    manifest['layers'][name] = [x0 - PX * ext, y0 - PY * ext, x1 - PX * ext, y1 - PY * ext]

edge = [(1484,893),(1560,896),(1700,902),(1900,912),(2080,919),(2260,925),(2330,929),(2576,940)]   # back lip of the near counter
items = [[(1919,896),(1941,896),(1941,930),(1919,930)], [(1969,884),(1974,881),(1998,881),(2002,886),(2002,930),(1969,930)],
         [(2005,903),(2010,899),(2017,900),(2021,898),(2026,902),(2027,930),(2005,930)], [(1501,890),(1505,885),(1510,885),(1514,892),(1514,910),(1501,910)]]
counter = poly([(1130,1130),(1130,905),(1484,893)] + edge + [(2576,1130)], blur=.5)
counter[:, W-1] = counter[:, W-2]
for it in items[1:]: counter = np.maximum(counter, poly(it, blur=.5))

# ------------------------------------------------------------------ interior, figures removed
figs = np.maximum.reduce([M[k] for k in ('player', 'parm', 'pmug', 'man', 'woman', 'jerk')])
fm = grow(figs, 4); fm = np.maximum(fm, 0)
keep = grow(M['mmug'], 0)
clean = src
for b in [(1240,640,1560,1020), (1660,640,2040,900), (2000,700,2310,960)]:
    m = np.zeros_like(fm); m[b[1]:b[3], b[0]:b[2]] = fm[b[1]:b[3], b[0]:b[2]]
    cx, cy = (b[0]+b[2])//2, (b[1]+b[3])//2
    bx = (cx-256, cy-256, cx+256, cy+256); clean = lama(clean, m, bx)
clean = grain(clean, fm)
Image.fromarray(clean.astype(np.uint8)).save(sys.argv[2] + '/clean.png') if len(sys.argv) > 2 else None

# plate behind the near counter: hide its loose items and a strip below its lip
back = clean; im = np.zeros((H, W), np.uint8)
for it in items: im = np.maximum(im, grow(poly(it), 3))
back = lama(back, im, (1700, 660, 2212, 1172)); back = lama(back, im, (1300, 660, 1812, 1172))

# ------------------------------------------------------------------ extend past the frame
yy, xx = np.mgrid[0:CH, 0:CW].astype(np.float32); X, Y = xx - PX, yy - PY
VX, VY = -3130., 611.                  # vanishing point of the diner's long side
def ext_diner(img):
    """reflect about the right edge, but along the perspective lines"""
    xs = np.where(X > W - 1, 2 * (W - 1) - X, X); ys = VY + (Y - VY) * (xs - VX) / (X - VX)
    return cv2.remap(img, xs, ys, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)

opening = [(811,376),(840,371),(930,366),(1200,353),(1600,336),(2000,312),(2330,286),(2576,271),(2576,1092),(2330,1077),(2060,1053),(1800,1030),(1430,1001),(1160,977),(1000,968),(947,967),(870,959),(825,948),(811,940)]
def along(x, x0, y0): return VY + (y0 - VY) * (x - VX) / (x0 - VX)
op = opening[:7] + [(2576,271),(CW,along(CW,2576,271)),(CW,along(CW,2576,1092)),(2576,1092)] + opening[9:]
size = (CW, CH); off = (PX, PY)
outer = [(853,112),(905,102),(1000,89),(1100,74),(1200,61),(1290,47),(1400,32),(1680,0),(2576,-104),(CW,-265),(CW,1690),(2576,1492),(2100,1406),(1600,1316),(1200,1235),(1000,1186),(830,1138),(806,1125),(805,1082),(813,1075),(813,1015),(804,1008),(803,975),(784,950),(790,938),(811,935),(811,376),(803,370),(803,318),(795,312),(792,270),(781,258),(783,240),(815,228),(855,220)]
hull = poly(outer, size, off, .5); hole = poly(op, size, off, .5)
mull = np.maximum(poly([(931,350),(950,350),(947,980),(926,980)], size, off, .5), poly([(2330,270),(2352,270),(2353,1100),(2328,1100)], size, off, .5))
mull = np.maximum(mull, poly([(2799,240),(2819,240),(2820,1125),(2798,1125)], size, off, .5))
shell_a = np.maximum(hull * (1 - hole), mull)

nosig = src; sm = np.zeros((H, W), np.uint8); sm[1352:1396, 2340:2520] = 1; nosig = lama(src, sm, (2064, 894, 2576, 1406))
sh = ext_diner(nosig)
inside = (X >= 0) & (X < W) & (Y >= 0) & (Y < H); sh[inside] = src.reshape(-1, 3)
# sign and fascia above the frame, bulkhead below it
sign = np.array([62, 27, 18], np.float32); up = (Y < 0)
tail = cv2.GaussianBlur(sh[PY:PY+3].mean(0)[None], (0, 0), 25)[0]
g = np.random.default_rng(3).normal(0, 1, (CH, CW)).astype(np.float32); g = cv2.GaussianBlur(g, (0, 0), sigmaX=14, sigmaY=2) * 16
f = np.clip(-Y / 60, 0, 1)[..., None]
sh = np.where(up[..., None], tail[None] * (1 - f) + sign * f + g[..., None], sh)
low = (Y >= H); dark = np.array([28, 35, 37], np.float32); f = np.clip((Y - H) / 90, 0, 1)[..., None]
sh = np.where(low[..., None], sh * (1 - f) + (dark + g[..., None] * .6) * f, sh)
sh = np.clip(sh, 0, 255).astype(np.float32)

# mullion pixel at the reflected post comes from the real one
save('shell', sh, shell_a)

mullL = grow(mull[PY:PY+H, PX:PX+W], 3); bk = back
bk = lama(bk, mullL, (1950, 260, 2576, 886)); bk = lama(bk, mullL, (2064, 620, 2576, 1132)); bk = lama(bk, mullL, (700, 340, 1212, 852)); bk = lama(bk, mullL, (700, 600, 1212, 1112))
cl = lama(clean, mullL, (2064, 620, 2576, 1132)); tm = grow(poly(items[0]), 5); cl = grain(lama(cl, tm, (1802, 720, 2058, 976)), tm)
def pad_hole(img, r=34):
    """continue interior colour behind the shell so parallax never opens a gap"""
    a = hole[PY:PY+H, PX:PX+W]; idx = ndi.distance_transform_edt(a < .98, return_distances=False, return_indices=True)
    return np.where((a < .98)[..., None], img[idx[0], idx[1]], img)
def crop_ext(img): return ext_diner(img)
big = cv2.dilate((hole > .02).astype(np.uint8), np.ones((121, 121), np.uint8)).astype(np.float32); big[:, :PX + 811] = 0; big = np.maximum(big, hole)
box = (PX + 805, PY + 150, CW, PY + 1200)
save('interior', ext_diner(pad_hole(bk)), big, box)
ca = ext_diner(counter); ca[:, :PX + 1130] = 0
save('counter', ext_diner(pad_hole(cl)), ca * big, (PX + 1130, PY + 870, CW, PY + 1200))

# ------------------------------------------------------------------ street: everything behind the diner
hm = grow(hull, 7); hin = hm[PY:PY+H, PX:PX+W]
fl = lama(nosig, hin, (0, 0, W, H), 0)
for y in (0, 200, 420, 700, 894): fl = lama(fl, (hin * (xx[:H, :W] < 1000)).astype(np.uint8), (560, y, 1072, y + 512), 0)
# left: reflected, sheared so that kerb and pavement keep falling away; top: next storey is a reflection; right half of the top is night sky
ax = np.maximum(-X, 0); t = np.clip((Y - 915) / 335, 0, 1); m = -.15 * t * t * (3 - 2 * t)
sky = np.array([24, 32, 34], np.float32) + g[..., None] * .5
a = np.zeros((H, W), np.float32); a[:300, 1286:] = 1; a = (a * hin)[..., None]; fl = fl * (1 - a) + sky[PY:PY+H, PX:PX+W] * a; fl[:14, 1290:1700] = fl[14:28, 1290:1700]
ys = np.abs(Y + 2 * m * ax)
ys = np.where(ys > H - 1, 2 * (H - 1) - ys, ys)
xs = np.where((X > 790) & (X < 1290) & (Y < 0), X - 681, np.minimum(np.abs(X), W - 1))      # three window bays over
st = cv2.remap(fl, xs, ys, cv2.INTER_LINEAR)
sky = np.array([24, 32, 34], np.float32) + g[..., None] * .5
a = (np.clip((X - 1286) / 6, 0, 1) * (Y < 0))[..., None]; st = st * (1 - a) + sky * a
# pavement below the frame
last = cv2.GaussianBlur(fl[1360:1400].mean(0)[None], (0, 0), 60)[0]; last[1650:] = last[1650]
lc = last[np.clip(np.abs(X[0]), 0, W - 1).astype(int)][None]
g2 = cv2.GaussianBlur(np.random.default_rng(9).normal(0, 1, (CH, CW)).astype(np.float32), (0, 0), sigmaX=60, sigmaY=9) * 130
fade = np.clip(1 - (Y - H) / 900, .5, 1)[..., None]; pave = lc * fade + g2[..., None] * np.array([.8, 1, .9], np.float32)
foot = np.interp(X[0], [800, 1600, 2100, 2576, CW], [1125, 1316, 1406, 1492, 1690])[None]
pave = pave * (1 - .72 * np.exp(-np.maximum(Y - foot, 0) / 13))[..., None]                      # the diner's own shade
under_ = np.where((hm[..., None] > 0) & (Y[..., None] > 1240) & (Y[..., None] < H) & (X[..., None] < W) & (X[..., None] > 1650), pave, np.where(Y[..., None] >= H, np.where((Y[..., None] < H + 60) & (X[..., None] < 2060), st * (1 - np.clip((Y - H) / 60, 0, 1))[..., None] + pave * np.clip((Y - H) / 60, 0, 1)[..., None], pave), st))
st = under_
b = np.zeros((CH, CW), np.uint8); b[PY-390:PY+300, PX-88:PX-20] = 1      # split the doubled window at the left seam
st = lama(st, b, (PX-330, PY-400, PX+182, PY+112)); st = lama(st, b, (PX-330, PY-150, PX+182, PY+362))
st[inside & (hm == 0) & ((Y > 14) | (X < 1290))] = nosig[(hin == 0) & ((yy[:H, :W] > 14) | (xx[:H, :W] < 1290))]
st = grain(st, hm)
save('street', st)
# the few pixels of street touching the diner, as painted; shown only once the camera has landed
save('seam', nosig, cv2.GaussianBlur(grow(hull, 10)[PY:PY+H, PX:PX+W].astype(np.float32), (0, 0), 1), (770, 0, W, H))
[q.result() for q in jobs]
json.dump(manifest, open(OUT + '/manifest.json', 'w'), indent=1)

# rest-pose check: compositing every plate must give the painting back
def over(dst, name, ):
    im = np.array(Image.open(f'{OUT}/{name}.webp').convert('RGBA')).astype(np.float32); x0, y0, x1, y1 = manifest['layers'][name]
    X0, Y0, X1, Y1 = max(x0,0), max(y0,0), min(x1,W), min(y1,H); c = im[Y0-y0:Y1-y0, X0-x0:X1-x0]; a = c[..., 3:] / 255
    dst[Y0:Y1, X0:X1] = dst[Y0:Y1, X0:X1] * (1 - a) + c[..., :3] * a
d = np.zeros_like(src)
for n in ('street','seam','interior','counter','shell'):
    if n in manifest['layers']: over(d, n)
e = np.abs(d - src).max(2); e[660:1010, 1290:2290] = 0; print('plates-only diff mean %.3f  >12: %.4f%%' % (e.mean(), (e > 12).mean() * 100))
if len(sys.argv) > 2:
    Image.fromarray(d.astype(np.uint8)).save(sys.argv[2] + '/comp.png'); Image.fromarray(np.clip(e * 4, 0, 255).astype(np.uint8)).save(sys.argv[2] + '/diff.png')
    Image.fromarray(st.astype(np.uint8)).resize((CW//3, CH//3)).save(sys.argv[2] + '/street.png')
    Image.fromarray(np.dstack([sh * shell_a[..., None] + np.array([255,0,255]) * (1 - shell_a[..., None])]).astype(np.uint8)).resize((CW//3, CH//3)).save(sys.argv[2] + '/shell.png')
