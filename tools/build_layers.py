"""Cuts the painting into layered, inpainted plates for the three.js scene.

usage: python tools/build_layers.py <lama_fp32.onnx>   (see common.py for requirements)
"""
from common import *
import extend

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
# what lies past the frame is painted in extend.py
opening = [(811,376),(840,371),(930,366),(1200,353),(1600,336),(2000,312),(2330,286),(2576,271),(2576,1092),(2330,1077),(2060,1053),(1800,1030),(1430,1001),(1160,977),(1000,968),(947,967),(870,959),(825,948),(811,940)]
right = lambda l: float(extend.Bands.run(l, np.array([CW - PX], np.float32))[0])
op = opening[:7] + [(2576,271),(CW-PX,right([(2330,286),(2576,271)])),(CW-PX,right(extend.BULKHEAD[0])+6),(2576,1092)] + opening[9:]
size = (CW, CH); off = (PX, PY)
outer = [(853,112),(905,102),(1000,89),(1100,74),(1200,61),(1290,47)] + extend.CORNICE[0][2:] + [(CW-PX,right(extend.CORNICE[0])),(CW-PX,right(extend.BULKHEAD[4])),(2576,1519),(2300,1464),(2100,1424),(2000,1404),(1900,1385),(1600,1328),(1200,1235),(1000,1186),(830,1138),(806,1125),(805,1082),(813,1075),(813,1015),(804,1008),(803,975),(784,950),(790,938),(811,935),(811,376),(803,370),(803,318),(795,312),(792,270),(781,258),(783,240),(815,228),(855,220)]
hull = poly(outer, size, off, .5); hole = poly(op, size, off, .5)
mull = np.maximum(poly([(931,350),(950,350),(947,980),(926,980)], size, off, .5), poly([(2330,270),(2352,270),(2353,1100),(2328,1100)], size, off, .5))
shell_a = np.maximum(hull * (1 - hole), mull)

nosig = src; sm = np.zeros((H, W), np.uint8); sm[1352:1396, 2340:2520] = 1; nosig = lama(src, sm, (2064, 894, 2576, 1406))
sh = extend.shell(nosig, hull); sh[(X >= 0) & (X < W) & (Y >= 0) & (Y < H)] = src.reshape(-1, 3)
inside = (X >= 0) & (X < W) & (Y >= 0) & (Y < H)

save('shell', sh, shell_a)

mullL = grow(mull[PY:PY+H, PX:PX+W], 3); bk = back
bk = lama(bk, mullL, (1950, 260, 2576, 886)); bk = lama(bk, mullL, (2064, 620, 2576, 1132)); bk = lama(bk, mullL, (700, 340, 1212, 852)); bk = lama(bk, mullL, (700, 600, 1212, 1112))
cl = lama(clean, mullL, (2064, 620, 2576, 1132)); tm = grow(poly(items[0]), 5); cl = grain(lama(cl, tm, (1802, 720, 2058, 976)), tm)
def pad_hole(img, r=34):
    """continue interior colour behind the shell so parallax never opens a gap"""
    a = hole[PY:PY+H, PX:PX+W]; idx = ndi.distance_transform_edt(a < .98, return_distances=False, return_indices=True)
    return np.where((a < .98)[..., None], img[idx[0], idx[1]], img)
big = cv2.dilate((hole > .02).astype(np.uint8), np.ones((121, 121), np.uint8)).astype(np.float32); big[:, :PX + 811] = 0; big = np.maximum(big, hole)
box = (PX + 805, PY + 150, CW, PY + 1200)
def widen(img):
    """the room carries on past the frame; behind the shell its edge colours carry on up and down"""
    o = extend.inside_diner(img); p = np.zeros((CH, CW, 3), np.float32); p[PY:PY+H, PX:PX+W] = pad_hole(img); m = hole > .98; idx = ndi.distance_transform_edt(~m, return_distances=False, return_indices=True); q = o[idx[0], idx[1]]
    p[:, PX+W:] = np.where(m[:, PX+W:, None], o[:, PX+W:], q[:, PX+W:]); p[PY+H:] = q[PY+H:]; p[:PY] = q[:PY]; return p
save('interior', widen(bk), big, box)
ca = np.zeros((CH, CW), np.float32); ca[PY:PY+H, PX:PX+W] = counter; lip = 940 + .0445 * (X - 2576); ca[:, PX+W:] = np.clip(Y - lip + .5, 0, 1)[:, PX+W:]; ca[PY+H:] = 1; ca[:, :PX + 1130] = 0
save('counter', widen(cl), ca * big, (PX + 1130, PY + 870, CW, PY + 1200))

# ------------------------------------------------------------------ street: everything behind the diner
hm = grow(hull, 7); hin = hm[PY:PY+H, PX:PX+W]
fl = lama(nosig, hin, (0, 0, W, H), 0)
for y in (0, 200, 420, 700, 894): fl = lama(fl, (hin * (xx[:H, :W] < 1000)).astype(np.uint8), (560, y, 1072, y + 512), 0)
st = extend.street(fl, nosig, hin, hull)
k = (hin == 0) & ((yy[:H, :W] > 14) | (xx[:H, :W] < 1286)); st[PY:PY+H, PX:PX+W][k] = nosig[k]      # the frayed top edge of the night sky is left out
def heal(im, a, b):
    """carry the paint smoothly across the frayed rows a..b-1"""
    p, q = im[a-3:a].mean(0), im[b:b+2].mean(0); t = (np.arange(a, b) - a + 1)[:, None, None] / (b - a + 1); im[a:b] = p * (1 - t) + q * t
heal(st[:, PX:PX+1290], PY, PY + 5); heal(st[:, PX:PX+2000], PY + H - 4, PY + H); heal(st[PY:PY+H].transpose(1, 0, 2), PX, PX + 5)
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
