"""Paints the car and the room across the street with Hopper's own colours. usage: python tools/build_passers.py [preview.png]
(needs numpy pillow scipy opencv-python-headless)

Nothing is outlined. Forms are laid in as a few planes of light and dark, gone over with dabs of a loaded brush, and every colour
is then the nearest one that is really in the painting. The shade, the wall, the door and the woman are made out of his paint."""
import os, sys, numpy as np, cv2
from PIL import Image
from scipy.spatial import cKDTree
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = os.path.join(ROOT, 'public', 'layers')
src = np.array(Image.open(os.path.join(ROOT, 'assets-src', 'nighthawks.png')).convert('RGB')).astype(np.float32)
rng = np.random.default_rng(1942); C = lambda *a: np.array(a, np.float32)
G = lambda im, s, sy=None: cv2.GaussianBlur(im.astype(np.float32), (0, 0), sigmaX=s, sigmaY=s if sy is None else sy, borderType=cv2.BORDER_REPLICATE)
ss = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
def noise(h, w, s, sy=None): n = G(rng.normal(0, 1, (h + 40, w + 40)).astype(np.float32), s, sy)[20:20+h, 20:20+w]; return n / n.std()
PAL = np.unique(src.reshape(-1, 3).astype(np.uint8), axis=0).astype(np.float32); TREE = cKDTree(PAL * C(1, 1.15, .9)); print('colours in the painting:', len(PAL))
def his(im, wob=3.):
    """the nearest colours he used, unevenly mixed"""
    h, w = im.shape[:2]; j = im + noise(h, w, 1.1)[..., None] * wob + noise(h, w, .6)[..., None] * wob * .5; return PAL[TREE.query(j.reshape(-1, 3) * C(1, 1.15, .9))[1]].reshape(im.shape)
def ragged(a, amt=1.6, s=2.2):
    """a dry brush never leaves a clean edge"""
    h, w = a.shape[:2]; y, x = np.mgrid[0:h, 0:w].astype(np.float32); return cv2.remap(a.astype(np.float32), x + noise(h, w, s) * amt, y + noise(h, w, s) * amt, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
def dabs(im, sizes, ang=None, jit=5., dens=1.6, seed=0):
    """go over it with a loaded brush: each dab takes one colour from under its middle"""
    r = np.random.default_rng(seed); h, w = im.shape[:2]; out = im.copy(); g = G(im.mean(2), 3); gx, gy = cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1); a0 = np.arctan2(gx, -gy); st = np.hypot(gx, gy)
    for L, W in sizes:
        b = G(im, W * .45); n = int(h * w / (L * W) * dens); xs, ys = r.integers(0, w, n), r.integers(0, h, n)
        for x, y in zip(xs, ys):
            a = a0[y, x] if st[y, x] > 6 or ang is None else ang + r.normal(0, .12); l, k = L * r.uniform(.6, 1.2), W * r.uniform(.6, 1.15); R = int(l / 2 + 3); y0, y1, x0, x1 = max(y-R, 0), min(y+R+1, h), max(x-R, 0), min(x+R+1, w)
            yy, xx = np.mgrid[y0-y:y1-y, x0-x:x1-x]; u, v = xx * np.cos(a) + yy * np.sin(a), -xx * np.sin(a) + yy * np.cos(a); m = np.clip(1.4 - ((2 * u / l) ** 4 + (2 * v / k) ** 2) * 1.4, 0, 1) * (.62 + .30 * np.sin(v * 3.1 + r.uniform(0, 6)))
            out[y0:y1, x0:x1] += (b[y, x] + r.normal(0, jit) * C(1, .95, .8) - out[y0:y1, x0:x1]) * m[..., None]
    return np.clip(out, 0, 255)
def bleed(im, a):
    from scipy import ndimage as ndi
    i = ndi.distance_transform_edt(a < .6, return_distances=False, return_indices=True); return np.where((a < .6)[..., None], im[i[0], i[1]], im)
def save(n, im, a): Image.fromarray(np.dstack([np.clip(bleed(im, a), 0, 255), np.clip(a, 0, 1) * 255]).round().astype(np.uint8)).save(f'{OUT}/{n}.webp', quality=90, method=6, exact=True); print(n, im.shape, os.path.getsize(f'{OUT}/{n}.webp'))
class Board:
    """planes, laid one over another; coordinates in the drawing's own units, SS samples to a pixel"""
    SS = 3
    def __init__(s, w, h, k=1., off=(0, 0), ground=(0, 0, 0)): s.w, s.h, s.k, s.off = w, h, k, off; s.im = np.zeros((h, w, 3), np.float32) + C(*ground); s.a = np.zeros((h, w), np.float32); s.y, s.x = np.mgrid[0:h, 0:w].astype(np.float32); s.x = s.x / k - off[0]; s.y = s.y / k - off[1]
    def mask(s, path, soft=.7):
        pts = np.array(flat(path)); m = np.zeros((s.h * s.SS, s.w * s.SS), np.uint8); cv2.fillPoly(m, [np.round((pts + s.off) * s.k * s.SS * 16).astype(np.int32)], 255, cv2.LINE_AA, 4); return G(cv2.resize(m, (s.w, s.h), interpolation=cv2.INTER_AREA) / 255., soft)
    def lay(s, m, c, solid=False): s.im = s.im * (1 - m[..., None]) + (c if np.ndim(c) == 3 else C(*c)) * m[..., None]; s.a = np.maximum(s.a, m) if solid else s.a
    def oval(s, cx, cy, rx, ry, soft=.7): return s.mask([(cx + rx * np.cos(t), cy + ry * np.sin(t)) for t in np.linspace(0, 2 * np.pi, 60)], soft)
def flat(p):
    """points, with six-number entries as cubic curves"""
    o = []
    for q in p:
        if len(q) == 2: o.append(q)
        else: a = o[-1]; o += [tuple((1-t)**3 * a[i] + 3*(1-t)**2*t * q[i] + 3*(1-t)*t*t * q[2+i] + t**3 * q[4+i] for i in (0, 1)) for t in np.linspace(.05, 1, 20)]
    return o

# ================================================================== the car
B = Board(1010, 395, .9186, (60, 40)); X, Y = B.x, B.y
body = [(24, 292), (22, 262), (20, 226, 40, 190, 88, 160), (152, 112, 214, 66, 330, 50), (410, 41, 500, 44, 556, 60), (600, 74, 630, 104, 652, 136), (742, 138, 850, 146, 900, 178), (930, 198, 938, 236, 934, 292)]
# light: the diner, in front and to the right, thin and green; the street gives a little back from below
side = C(34, 47, 47); top = C(104, 132, 106); under = C(24, 27, 26); m = B.mask(body, .8); yb = lambda pts: np.interp(X, *np.array(flat(pts)).T)
roof = yb([(22, 250), (22, 230, 40, 190, 88, 160), (152, 112, 214, 66, 330, 50), (410, 41, 500, 44, 556, 60), (600, 74, 630, 104, 652, 136), (742, 138, 850, 146, 900, 178), (930, 198, 934, 226, 936, 250)]); d = Y - roof
g = side * (1 - ss(150, 290, Y))[..., None] + under * ss(150, 290, Y)[..., None]; g = g + (C(58, 74, 68) - g) * (ss(196, 208, Y) * ss(262, 218, Y) * .55)[..., None]                       # a dull reflection along the doors
g = g + (top - g) * (ss(30, 4, d + noise(395, 1010, 40, 4) * 2.2) * (.50 + .45 * ss(380, 860, X)))[..., None]; g = g + (C(150, 166, 128) - g) * (ss(9, 2, np.abs(d - 8) + noise(395, 1010, 50, 3) * 1.6) * ss(560, 760, X) * ss(900, 820, X) * .75)[..., None]     # planes that face the sky
B.lay(m, g, True)
# the glass: dark, with one flat piece of the street in it
gl = [[(230, 142), (262, 100), (296, 84, 340, 76, 392, 73), (392, 145)], [(410, 73), (450, 71, 510, 74, 546, 90), (566, 104, 580, 124, 588, 143), (410, 145)]]
for p in gl: B.lay(B.mask(p, .9), (27, 36, 38))
B.lay(B.mask([(262, 142), (306, 82), (352, 76), (318, 143)], 1.4) * .8, (56, 84, 80)); B.lay(B.mask([(520, 143), (540, 90), (566, 108), (586, 142)], 1.4) * .7, (62, 92, 84)); B.lay(B.mask([(598, 96), (612, 104), (640, 138), (618, 141)], 1.) * .8, (70, 100, 88))
w = B.mask(gl[1], .6); B.lay(B.mask([(440, 150), (444, 128, 462, 124, 474, 122), (474, 112), (466, 108), (468, 103), (474, 101), (475, 90, 484, 87, 492, 88), (503, 89, 505, 97, 505, 102), (512, 104), (506, 107), (507, 118, 502, 122, 497, 124), (512, 127, 520, 136, 524, 150)], 1.) * w, (21, 23, 22)); B.lay(B.oval(500, 113, 5, 8, 1.) * w, (104, 72, 50))       # hat, shoulder, a bit of cheek
# wings: rounded forms, lit along the crown
for cx, a, b, y0 in ((196, 130, 98, 206), (776, 152, 96, 200)):
    f = [(cx - a, 298), (cx - a, y0 + b * .35, cx - a * .62, y0, cx, y0), (cx + a * .62, y0, cx + a, y0 + b * .35, cx + a, 298)]; fm = B.mask(f, 1.2); u = np.clip((X - cx) / a, -1, 1); crown = y0 + b * (1 - np.sqrt(np.clip(1 - u ** 2, 0, 1))) ; k = Y - crown + noise(395, 1010, 34, 5) * 1.8
    c = C(35, 44, 43) * ss(120, 20, k)[..., None] + under * (1 - ss(120, 20, k))[..., None]; c = c + (C(84, 108, 90) - c) * (ss(30, 6, k) * (.45 + .45 * ss(-.6, .5, u)))[..., None]; c = c + (C(150, 168, 130) - c) * (ss(8, 2, np.abs(k - 10)) * ss(.55, .15, np.abs(u - .12)) * .7)[..., None]; B.lay(fm, c, True); B.lay(B.mask([(cx - a - 6, 298), (cx - a - 6, y0 + b * .3, cx - a * .62, y0 - 6, cx, y0 - 5), (cx - a * .1, y0 + 2), (cx - a * .60, y0 + 6, cx - a + 6, y0 + b * .45, cx - a + 6, 298)], 2.5) * .35, (20, 23, 22))
B.lay(B.mask([(24, 286), (936, 286), (932, 302), (28, 302)], 1.5), (21, 22, 21), True)
for cx in (200, 770):
    B.lay(B.oval(cx, 292, 55, 54, 1.2), (19, 20, 19), True); B.lay(B.oval(cx, 292, 55, 54, 1.) * ss(38, 45, np.hypot(X - cx, Y - 292)) * ss(52, 47, np.hypot(X - cx, Y - 292)) * ss(-20, 40, X - cx - (Y - 292)) * .6, (74, 82, 72)); B.lay(B.oval(cx, 292, 27, 27, 1.5), (52, 62, 56)); B.lay(B.oval(cx + 4, 287, 14, 13, 2.) * .9, (128, 142, 112))
for p, c in (([(904, 286), (958, 284), (960, 295), (904, 298)], (112, 126, 100)), ([(2, 284), (52, 288), (52, 299), (4, 296)], (96, 110, 90)), ([(912, 236), (930, 232), (932, 272), (914, 276)], (78, 92, 78))): B.lay(B.mask(p, 1.2), c, True)
B.lay(B.oval(908, 212, 13, 19, 1.4), (120, 118, 84)); B.lay(B.oval(912, 213, 10, 16, 1.2), (240, 226, 160)); B.lay(B.oval(42, 226, 9, 14, 1.4), (150, 44, 26)); B.lay(B.oval(43, 224, 4, 7, 1.2), (206, 78, 44))
im = dabs(B.im, [(60, 15), (30, 9)], 0., 3., 1.5, 5) * .45 + B.im * .55; im = im * .7 + dabs(im, [(14, 4)], None, 4., 1.2, 6) * .3; a = np.clip(ragged(B.a, 1.1, 3.2) * 1.5 - .25, 0, 1)
tooth = src[430:800, 1080:1290]; tooth = np.tile(tooth - G(tooth, 7), (2, 5, 1))[:395, :1010]; im = his((im - 40) * 1.12 + 42 + tooth * .55, 1.3)
sm = lambda q: cv2.blur(q, (5, 1))                                                    # just enough to know it is moving
im, a = sm(bleed(im, a)) * .6 + bleed(im, a) * .4, sm(a)
sh = ss(1., .55, np.hypot((X - 480) / 530, (Y - 336) / (27 + noise(395, 1010, 26, 8) * 2))) * .74; aa = a + sh * (1 - a); im = (im * a[..., None] + C(20, 24, 23) * (sh * (1 - a))[..., None]) / np.maximum(aa, 1e-3)[..., None]; car, cara = im, aa; save('car', im, aa)

# ================================================================== a room across the street
x0, y0, x1, y1 = 210, 34, 326, 292; W, H = x1 - x0, y1 - y0; pane = src[y0:y1, x0:x1]; yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32); inr = (xx > 213) & (xx < 321) & (yy > 40) & (yy < 268)
glass = (inr & (pane[..., 0] - pane[..., 1] < 9) & (pane.mean(2) < 64)).astype(np.uint8); glass = cv2.morphologyEx(cv2.morphologyEx(glass, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)); cv2.rectangle(glass, (12, 16), (102, 226), 1, -1); mask = G(glass.astype(np.float32), .8)          # his own window, wherever its edge wandered to
# wall: the diner's yellow by a weaker bulb; door: the diner's door
wl = src[430:430+H, 2068:2068+W]; lamp = np.exp(-(((xx - 292) / 62) ** 2 + ((yy - 150) / 74) ** 2)); wall = wl * (C(.62, .58, .44) + C(.26, .26, .24) * lamp[..., None]); wall *= (1 - .30 * ss(246, 214, xx) - .18 * ss(200, 262, yy))[..., None]
door = src[528:870, 2428:2536].copy(); door[128:180, 34:72] = door[70:122, 34:72]; dr = cv2.resize(door, (46, 150), interpolation=cv2.INTER_AREA); room = wall.copy(); X0 = 74; h_ = H - (132 - y0); room[132-y0:, X0:W] = cv2.resize(dr, (46, h_))[:, :W-X0] * C(.62, .66, .80); room[128-y0:132-y0, X0-4:W] *= .55; room[132-y0:, X0-4:X0] *= .5
f = np.s_[136-y0:172-y0, 226-x0:250-x0]; room[f] = C(58, 40, 28); room[139-y0:169-y0, 229-x0:247-x0] = cv2.resize(src[870:920, 560:620], (18, 30), interpolation=cv2.INTER_AREA) * .9 + 12
room = his(dabs(G(room, .8), [(14, 5), (8, 3)], np.pi / 2 - .1, 5., 1.5, 8) * .6 + room * .4, 3.)
# the shade: his, let down, with the lamp behind it. Where light comes through one of them he used this green
own = src[48:114, 222:316]; det = own - G(own, 8); th = 232; sd = np.zeros((th, W, 3), np.float32); tile = np.vstack([det, det[::-1], det, det[::-1]])[:th]; tile = np.hstack([tile, tile[:, ::-1]])[:, :W]; t = np.linspace(0, 1, th)[:, None, None]
sd[:] = C(31, 62, 47) * (1 - t) + C(58, 88, 52) * t; sd += tile * 2.4 + noise(th, W, 1.2, 26)[..., None] * 3.2 + noise(th, W, 22, 30)[..., None] * 3.; sd[-7:-3] *= .55; sd[-3:] *= .8; sd = his(dabs(sd, [(16, 3)], np.pi / 2, 3., 1.2, 9) * .5 + sd * .5, 2.5)
# ------------------------------------------------------------------ the woman: his brushwork, dark hair, a pale slip, one arm across herself
tx = np.array(Image.open(f'{OUT}/woman.webp').convert('RGB')).astype(np.float32); ox, oy = 1868, 684
def pm(pts): m = np.zeros((206 * 4, 128 * 4), np.uint8); cv2.fillPoly(m, [np.round((np.array(pts, np.float32) - [ox, oy]) * 64).astype(np.int32)], 255, cv2.LINE_AA, 4); return G(cv2.resize(m, (128, 206), interpolation=cv2.INTER_AREA) / 255., .9)
sil = pm([(1918,700),(1925,692),(1940,689),(1955,694),(1963,702),(1967,716),(1970,730),(1972,744),(1976,752),(1983,757),(1987,766),(1988,778),(1984,790),(1980,803),(1976,820),(1972,838),(1969,858),(1898,860),(1896,846),(1890,820),(1885,800),(1880,792),(1877,784),(1878,770),(1883,761),(1893,757),(1892,748),(1901,738),(1908,720),(1912,708)]); face = pm([(1922,712),(1936,707),(1953,711),(1959,720),(1960,738),(1957,752),(1949,761),(1941,764),(1932,758),(1924,748),(1919,738),(1918,726)])
r_, g_, b_ = tx[..., 0], tx[..., 1], tx[..., 2]; l = tx.mean(2); py, px = np.mgrid[oy:oy+206, ox:ox+128].astype(np.float32)
hair = np.clip(ss(1.35, 1.75, r_ / (g_ + 1)) * (py < 762) * (1 - G((face > .5).astype(np.float32), 1.2) * (py > 715)), 0, 1); dress = np.clip(ss(1.75, 2.1, r_ / (g_ + 1)) * (py > 755), 0, 1)
ramp = lambda v, stops: np.stack([np.interp(v, [q[0] for q in stops], [q[1][i] for q in stops]) for i in range(3)], -1).astype(np.float32)
im = tx * C(.93, .84, .68); im = im * (1 - hair[..., None]) + ramp(l, [(30, (24, 20, 17)), (70, (42, 30, 22)), (110, (74, 48, 30)), (150, (122, 80, 44))]) * hair[..., None]; im = im * (1 - dress[..., None]) + ramp(l, [(28, (92, 60, 46)), (60, (138, 98, 74)), (95, (182, 142, 108)), (130, (222, 190, 146))]) * dress[..., None]
fig = np.zeros((330, 150, 3), np.float32); fa = np.zeros((330, 150), np.float32); fy, fx = np.mgrid[0:330, 0:150].astype(np.float32); fx += 1858; fy += oy
# below the counter he never painted her; carry the slip down in the same three tones
Lx, Rx = np.interp(fy, [846, 880, 930, 1010], [1899, 1892, 1887, 1890]), np.interp(fy, [846, 880, 930, 1010], [1971, 1978, 1984, 1982]); u = (fx - Lx) / (Rx - Lx) + noise(330, 150, 5, 20) * .03; sk = ramp(u * 100, [(0, (196, 158, 118)), (22, (218, 184, 140)), (45, (170, 128, 96)), (70, (126, 88, 66)), (100, (92, 62, 48))]); sk *= (1 - .16 * np.exp(-((u - .5 - .10 * np.sin(fy / 31)) / .05) ** 2))[..., None]; sa = ss(Lx - 1, Lx + 1.5, fx) * ss(Rx + 1, Rx - 1.5, fx) * ss(842, 850, fy)
fig += sk * sa[..., None]; fa = np.maximum(fa, sa); q = np.s_[0:206, 10:138]; fig[q] = fig[q] * (1 - sil[..., None]) + im * sil[..., None]; fa[q] = np.maximum(fa[q], sil)
rs = np.array(Image.open(f'{OUT}/woman_rest.webp').convert('RGB')).astype(np.float32); rm = np.zeros((38 * 4, 122 * 4), np.uint8); cv2.fillPoly(rm, [np.round((np.array([(1862,858),(1861,850),(1868,845),(1880,843),(1891,847),(1900,852),(1925,850),(1950,846),(1966,842),(1973,846),(1970,858),(1962,861),(1935,863),(1910,865),(1896,864),(1870,863)], np.float32) - [1856, 832]) * 64).astype(np.int32)], 255, cv2.LINE_AA, 4); rm = G(cv2.resize(rm, (122, 38), interpolation=cv2.INTER_AREA) / 255., .8)
def put(im_, m_, x, y): s = np.s_[int(y)-oy:int(y)-oy+im_.shape[0], int(x)-1858:int(x)-1858+im_.shape[1]]; fig[s] = fig[s] * (1 - m_[..., None]) + im_ * m_[..., None]; fa[s] = np.maximum(fa[s], m_)
sd_ = G(rm, 2.2); put(np.zeros((38, 122, 3), np.float32) + C(70, 46, 36), np.roll(sd_, 4, 0) * .45 * (fa[832-oy:870-oy, 0:122] > .5) if False else np.roll(sd_, 4, 0)[:, :122] * .4, 1858, 832); put(rs * C(.93, .84, .68), rm, 1858, 832)
K = .44; sz = (round(150 * K), round(330 * K)); fg = cv2.resize(bleed(fig, fa), sz, interpolation=cv2.INTER_AREA); al = cv2.resize(fa, sz, interpolation=cv2.INTER_AREA); fg = np.clip((fg - 96) * 1.12 + 96, 0, 255)[:, ::-1]; al = np.clip(ragged(al[:, ::-1], .5, 1.3) * 1.3 - .15, 0, 1)          # turned round, so the lamp is on her right
dab = dabs(fg, [(5, 2.4)], None, 4., 1.0, 12); keepface = np.zeros(al.shape, np.float32); cv2.ellipse(keepface, (round((150 - 81) * K), round(52 * K)), (11, 15), 0, 0, 360, 1, -1); keepface = G(keepface, 1.5)[..., None]; fg = his(fg * keepface + (fg * .5 + dab * .5) * (1 - keepface), 2.)
# her arm, going up for the shade
A = Board(40, 74, 1., (20, 66)); A.lay(A.mask([(-8, 6), (-9, -4, -6, -14, 0, -24), (3, -31, 1, -40, -2, -49), (-3, -54), (-2, -60, 1, -64, 4, -63), (8, -62, 8, -57, 6, -51), (10, -42, 14, -34, 14, -25), (13, -12, 9, 0, 7, 8)], .7), (158, 108, 74), True)
A.lay(A.mask([(2, 6), (7, -6, 10, -16, 11, -25), (10, -35, 6, -44, 3, -52), (6, -51), (9, -42, 14, -34, 14, -25), (13, -12, 9, 0, 7, 8)], .8), (222, 184, 128)); A.lay(A.mask([(-8, 6), (-9, -4, -6, -14, 0, -24), (2, -28), (1, -16, -3, -6, -3, 6)], .9) * .85, (100, 62, 46)); A.lay(A.mask([(-9, 9), (-10, -1, -6, -8, 1, -9), (7, -8, 9, 0, 8, 9)], .9), (196, 156, 120), True); A.lay(A.mask([(-9, 9), (-10, 0, -7, -6, -2, -7), (-3, 0), (-3, 9)], 1.) * .8, (140, 100, 78)); arm = his(dabs(A.im, [(7, 2.6)], None, 4., 1.2, 14), 2.)
# all on one sheet: room | shade | woman | window mask, side by side
sheet = np.zeros((262, 484, 4), np.float32); 
def at(im_, a_, x): h, w = a_.shape; sheet[:h, x:x+w, :3] = bleed(im_, a_) if a_.min() < .6 else im_; sheet[:h, x:x+w, 3] = a_
at(room, np.ones((H, W), np.float32), 0); at(sd, np.ones((th, W), np.float32), 120); at(fg, al, 240); at(np.ones((H, W, 3), np.float32) * 255, mask, 316); at(arm, A.a * ss(70, 60, np.mgrid[0:74, 0:40][0] + noise(74, 40, 2)), 440)
print('sheet: room 0,', (W, H), 'shade 120,', (W, th), 'woman 240,', sz, 'mask', 316)
Image.fromarray(np.dstack([sheet[..., :3], sheet[..., 3] * 255]).clip(0, 255).round().astype(np.uint8)).save(f'{OUT}/lodger.webp', lossless=True, exact=True); print('lodger', os.path.getsize(f'{OUT}/lodger.webp'))
if len(sys.argv) > 1:
    bg = src[560:955, 0:800].copy(); pv = np.zeros((395 + 262 * 3 + 20, 1330, 3), np.float32) + 40; c = car * cara[..., None] + np.pad(bg, ((0, 0), (0, 210), (0, 0)), 'edge') * (1 - cara[..., None]); pv[:395, :1010] = c; s3 = np.repeat(np.repeat(sheet[..., :3] * sheet[..., 3:] + C(120, 0, 120) * (1 - sheet[..., 3:]), 3, 0), 3, 1); pv[405:405+786, :1330] = s3[:, :1330]; Image.fromarray(pv.clip(0, 255).astype(np.uint8)).save(sys.argv[1])
