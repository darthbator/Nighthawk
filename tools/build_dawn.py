"""Paints the same street at six in the morning, for whoever sits there long enough.

usage: python tools/build_dawn.py   (after build_layers.py; needs numpy pillow scipy opencv-python-headless)

The building across from the diner is very nearly the one in Hopper's own Early Sunday Morning (1930), so that is the light
it gets: a low sun from the right, raking along the brick, every sill and lintel throwing a long shadow to the left.
Brushwork is the painting's own; only the light and the colour are new. The scene brings the day up slowly between the two.
"""
import os, sys, json, numpy as np, cv2
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = os.path.join(ROOT, 'public', 'layers')
man = json.load(open(OUT + '/manifest.json'))['layers']; X0, Y0, X1, Y1 = man['street']
def load(n): return np.array(Image.open(f'{OUT}/{n}.webp').convert('RGBA')).astype(np.float32)
CH, CW = Y1 - Y0, X1 - X0; EX, EY = np.meshgrid(np.arange(CW, dtype=np.float32) + X0, np.arange(CH, dtype=np.float32) + Y0)
ss = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
def G(im, s, sy=None): return cv2.GaussianBlur(im.astype(np.float32), (0, 0), sigmaX=s, sigmaY=s if sy is None else sy, borderType=cv2.BORDER_REPLICATE)
def nblur(im, m, s): w = G(m.astype(np.float32), s); return G(im * m[..., None], s) / np.maximum(w, 1e-3)[..., None]
def run(l, x):
    px, py = np.array(l, np.float32).T; a = (py[1] - py[0]) / (px[1] - px[0]); b = (py[-1] - py[-2]) / (px[-1] - px[-2])
    return np.where(x < px[0], py[0] + (x - px[0]) * a, np.where(x > px[-1], py[-1] + (x - px[-1]) * b, np.interp(x, px, py))).astype(np.float32)
C = lambda *a: np.array(a, np.float32)
def field(s, sy, seed, ang=0):
    g = G(np.random.default_rng(seed).normal(0, 1, (CH // 4 + 200, CW // 4 + 200)).astype(np.float32), s / 4, sy / 4)
    if ang: g = cv2.warpAffine(g, cv2.getRotationMatrix2D((g.shape[1] / 2, g.shape[0] / 2), ang, 1.3), (g.shape[1], g.shape[0]), borderMode=cv2.BORDER_REFLECT)
    g = cv2.resize(g[100:-100, 100:-100], (CW, CH), interpolation=cv2.INTER_CUBIC); return g / g.std()

N = load('street')[..., :3]; lum = N.mean(2); HP = N - G(N, 13); hpl = HP.mean(2)
corner = 349                                                                       # the front turns a little here
ctop = run([(0, 331), (350, 337), (800, 352)], EX); cbot = run([(0, 400), (350, 402), (800, 408)], EX); base = run([(-60, 935), (0, 934), (200, 931), (350, 928), (570, 917), (800, 914)], EX)
bldg = (EX < 1288) & (EY < base); brick = bldg & (EY < ctop); shop = bldg & (EY >= cbot); corn = bldg & ~brick & ~shop
# ---------------------------------------------------------------- windows upstairs: (left, right, top of glass, sill, bottom of blind)
WIN = [(-244, -146, 34, 262, 162), (-22, 79, 37, 262, 172), (216, 319, 42, 265, 118), (450, 544, 47, 273, 186), (671, 765, 55, 281, 194), (884, 976, 61, 285, 139)]
WIN += [(xc - 48, xc + 48, sy - 226, sy, sy - 226 + bl) for xc, sy, bl in ((-196, -74, 40), (30, -73, 224), (268, -68, 96), (498, -61, 170), (716, -54, 60), (930, -47, 224), (1142, -40, 110))]
sl = lambda x, x0: .02 * (x - x0)
S = np.zeros_like(N)
# ---------------------------------------------------------------- sky: pale, warmer towards the roofs
t = ss(-330, 60, EY)[..., None]; sky = C(134, 172, 186) * (1 - t) + C(222, 214, 172) * t; skyd = hpl * 1.5 + field(90, 16, 5, 4) * 3.2 + field(26, 5, 6, 4) * 1.6; S[:] = sky + skyd[..., None] * C(1, .95, .8)
# ---------------------------------------------------------------- brick
red = (N[..., 0] > N[..., 1] * 1.45) & brick; flat = nblur(N, red & (EX < corner), 16); d1 = (N - flat); d2 = N - nblur(N, red & (EX >= corner), 16); d = np.where((EX < corner)[..., None], d1, d2).mean(2)
d = np.clip(np.where(red, d, 0), -14, 14); front = np.where(EX < corner, .90, 1.0) * (1 + .05 * field(150, 90, 7) + .035 * field(30, 60, 8)) * (1 + .05 * ss(330, -200, EY))
B = C(172, 80, 53) * front[..., None] + (d * 2.1 + np.where(red, 0, field(3, 9, 9) * 2.2))[..., None] * C(1.05, .8, .62); S = np.where(brick[..., None], B, S)
sh = np.zeros((CH, CW), np.float32)                                                 # everything the sun does not reach, 0..1
def quad(p, soft=1.1):
    m = np.zeros((CH, CW), np.uint8); cv2.fillPoly(m, [np.round((np.array(p, np.float32) - [X0, Y0]) * 16).astype(np.int32)], 255, cv2.LINE_AA, 4); return G(m.astype(np.float32) / 255, soft)
def cast(x0, x1, y0, y1, dx, dy, k=.62):                                            # a ledge's shadow, thrown left and down
    global sh; s = .02 * (x1 - x0); sh = np.maximum(sh, k * quad([(x0, y0), (x1, y0 + s), (x1, y1 + s), (x1 - dx, y1 + s + dy), (x0 - dx, y1 + dy), (x0 - dx, y0 + dy)]))
for l, r, top, sill, bl in WIN:
    if top > -160 or sill > -140:
        cast(l - 5, r + 5, sill + 4, sill + 17, 78, 27); cast(l - 5, r + 5, top - 11, top - 1, 34, 13, .55)
for l, r, top, sill, bl in WIN:
    w = r - l; box = np.s_[max(top - Y0 - 20, 0):max(sill - Y0 + 30, 0), max(l - X0 - 16, 0):r - X0 + 18]; x, y = EX[box], EY[box]; yy = y - sl(x, l); n = N[box]; h = hpl[box]; o = S[box]; s = sh[box]
    edge = lambda a, b, v, q=.9: ss(a - q, a + q, v) * ss(b + q, b - q, v)
    wob = field(4, 4, 11)[box] * .5
    pane = edge(l, r, x + wob) * edge(top, sill, yy + wob); blind = pane * ss(bl + 1, bl - 1, yy + wob)
    grad = np.clip((yy - bl) / max(sill - bl, 1), 0, 1)[..., None]; glass = C(34, 46, 50) + C(26, 34, 34) * (1 - grad) + (h * 1.8)[..., None] + (np.maximum(n.mean(2) - 34, 0) * 1.1)[..., None]
    shade = C(205, 196, 132) if (l * 7 + top) % 3 else C(118, 140, 104); shade = shade * (1 - .10 * np.clip((yy - top) / 60, 0, 1))[..., None] + (h * 2.2)[..., None]
    reveal = np.maximum(edge(r - 13, r + 2, x) * pane, edge(top - 2, top + 11, yy) * pane) * .55      # the sun comes past the jamb and leaves its own shadow
    lintel = edge(l - 5, r + 5, x + wob) * edge(top - 13, top, yy + wob); ledge = edge(l - 8, r + 8, x + wob) * edge(sill, sill + 17, yy + wob)
    for a, c in ((pane, glass), (blind, shade), (lintel, C(206, 186, 142) + (h * 2)[..., None]), (ledge, C(216, 196, 150) + (h * 2)[..., None])): o[:] = o * (1 - a[..., None]) + c * a[..., None]
    s[:] = np.where((pane > .3) | (lintel > .3) | (ledge > .3), 0, s); s[:] = np.maximum(s, reveal); s[:] = np.maximum(s, ledge * ss(sill + 11, sill + 16, yy) * .5)
# ---------------------------------------------------------------- the cornice between floors, and the shop fronts under it
kc = N * C(2.55, 2.5, 2.1) + C(40, 34, 14); kc = kc * .55 + G(kc, 26, .8) * .45; S = np.where(corn[..., None], kc, S)
m = shop; dark = ss(52, 26, lum); wood = N * C(2.0, 2.05, 1.95) + C(18, 22, 16); gl = N * 1.25 + C(12, 20, 23) + (C(46, 62, 66) * (.35 + .65 * ss(720, 420, EY))[..., None]) * (.75 + .25 * np.clip(field(60, 160, 14, 20), -1, 1))[..., None]
pane = np.zeros((CH, CW), bool)
for x0, x1, y0, y1 in ((-345, -92, 478, 842), (106, 370, 474, 758), (412, 520, 500, 885), (594, 846, 482, 748), (872, 1000, 420, 900)): pane |= (EX > x0) & (EX < x1) & (EY > y0) & (EY < y1)
pm = (G(pane.astype(np.float32), 1.2) * dark)[..., None]; w_ = wood * (1 - pm) + gl * pm; S = np.where(shop[..., None], w_, S)
lw = shop & (EX > 716) & (EX < 847) & (EY > 480) & (EY < 750); S = np.where(lw[..., None], np.minimum(N * C(1.35, 1.12, 1.0) + C(26, 22, 10), C(222, 218, 184)), S)
bench = shop & (N[..., 0] > N[..., 1] * 1.35) & (EY > 745) & (EY < 850); S = np.where(bench[..., None], N * C(1.75, 1.85, 1.7) + C(12, 12, 6), S)
cs = ss(cbot - 2, cbot + 1, EY) * ss(cbot + 58, cbot + 52, EY + .10 * ((EX + 400) % 233)) * shop; sh = np.maximum(sh, cs * .62)       # the cornice's shadow across the tops of the shops
for x0 in (-94, 78, 385, 569, 848): sh = np.maximum(sh, quad([(x0 - 34, 446), (x0, 434), (x0, 905), (x0 - 34, 922)], 1.6) * .50 * shop)      # and each pilaster's, to its left
# a barber's pole and a hydrant were always there, further along; you could not see them in the dark
def tube(x, w, y0, y1, c, stripes=False):
    a = quad([(x - w / 2, y0), (x + w / 2, y0), (x + w / 2, y1), (x - w / 2, y1)], .7)[..., None]; u = (EX - x) / (w / 2); sh_ = (1.10 - .55 * np.abs(u - .35) ** 1.5)[..., None]; col = np.broadcast_to(np.array(c, np.float32), S.shape)
    if stripes: p = ((EY + u * 7) / 11.) % 3; col = np.where((p < 1)[..., None], C(196, 62, 48), np.where((p < 2)[..., None], C(232, 224, 196), C(70, 96, 140)))
    S[:] = S * (1 - a) + (col * sh_ + (hpl * 1.2)[..., None]) * a
HP_ = hpl
tube(-122, 13, 640, 838, 0, True); tube(-122, 17, 628, 641, C(216, 196, 128)); tube(-122, 17, 837, 850, C(216, 196, 128)); sh = np.maximum(sh, quad([(-128, 640), (-128, 850), (-168, 866), (-168, 656)], 2) * .45)
# ---------------------------------------------------------------- the ground
gr = (EY >= base) | ((EX >= 1288) & (EY > 700)); kerb = run([(0, 1130), (100, 1112), (200, 1101), (350, 1084), (500, 1072), (800, 1052)], EX); g1 = run([(0, 1008), (200, 988), (350, 978), (800, 940)], EX)
low = G(N, 40); road = gr & (EY < kerb) & (EY > g1); near = gr & (EY >= kerb); walk = gr & ~road & ~near
dl = np.clip((N - G(N, 26)).mean(2), -16, 16); mix = (low.mean(2) - np.where(near, 118, 68)) * .22
tone = field(300, 40, 15, 14) * 3.5 + field(60, 9, 16, 14) * 2.2
S = np.where(near[..., None], C(214, 196, 156) + (dl * 1.7 + mix + tone)[..., None] * C(1, .97, .86), S); S = np.where(road[..., None], C(172, 158, 132) + (dl * 1.8 + tone)[..., None] * C(1, .97, .9), S); S = np.where(walk[..., None], C(206, 190, 152) + (dl * 1.6 + mix + tone * .6)[..., None], S)
line = np.exp(-((EY - kerb + 1) / 3.2) ** 2) * (gr & (EX < 830)); S = S * (1 - .26 * line[..., None]); line = np.exp(-((EY - g1) / 3.) ** 2) * (gr & (EX < 830)); S *= (1 - .22 * line[..., None])
def hydrant(pts, c, k=1.):                                                         # stands against the wall: below 910 the picture lies down flat
    a = quad([(x, y - 27) for x, y in pts], .8)[..., None]; S[:] = S * (1 - a) + (np.array(c, np.float32) * (1.12 - .34 * np.abs((EX + 222) / 12) * k)[..., None] + (hpl * 1.2)[..., None]) * a
hydrant([(-233, 893), (-213, 893), (-211, 934), (-235, 934)], (172, 64, 45)); hydrant([(-231, 884), (-215, 884), (-212, 895), (-234, 895)], (188, 76, 54)); hydrant([(-241, 904), (-205, 904), (-205, 912), (-241, 912)], (178, 68, 48), .5); hydrant([(-238, 930), (-208, 930), (-208, 937), (-238, 937)], (150, 56, 40), .5)
gs = np.zeros((CH, CW), np.float32)
gs = np.maximum(gs, quad([(-236, 911), (-212, 911), (-330, 945), (-480, 972), (-486, 966)], 2.2) * .8)                                            # the hydrant's long shadow
gs = np.maximum(gs, quad([(880, 1175), (800, 1128), (740, 1108), (560, 1040), (300, 986), (120, 960), (60, 938), (420, 918), (1000, 905), (1500, 1100)], 5) * .95)       # the diner's, right across the road
gs = np.maximum(gs, ss(0, 60, EY - (1335 - .115 * (EX - 200) + field(500, 500, 17) * 5)) * .95)                                                      # and that of whatever is behind us
gs = np.maximum(gs, quad([(1240, 1420), (1010, 1330), (330, 1172), (322, 1180), (985, 1345), (1190, 1440)], 2.4) * .72)                                # a lamp post's
sh = np.where(gr, np.maximum(gs, 0), sh); sh = np.maximum(sh, quad([(-236, 905), (-212, 905), (-262, 921), (-292, 921)], 2) * .7); sh = np.where(bldg, np.maximum(sh, ss(base - 46 + .05 * EX, base - 26 + .05 * EX, EY) * .55 * (EX > 60)), sh)
COOL = C(.50, .60, .78)
S = np.clip(S, 0, 255); S = S * (1 - sh[..., None]) + S * COOL * sh[..., None] + (sh * 6)[..., None] * C(.2, .6, 1.4)
S = np.clip(S + (HP * .35), 0, 250)
Image.fromarray(np.round(S).astype(np.uint8)).save(f'{OUT}/street_day.webp', quality=84, method=6)

# ================================================================ the diner's outside
L = load('shell'); al = L[..., 3:] / 255; n = L[..., :3]; h = n - G(n, 12); li = n.mean(2)
top = run([(853, 220), (1000, 206), (1300, 163), (1500, 133), (1700, 106), (1900, 77), (2100, 46), (2300, 10), (2576, -42)], EX); c3 = run([(1300, 240), (1500, 221), (1700, 202), (1900, 180), (2100, 155), (2300, 129), (2500, 103), (2576, 94)], EX); c5 = run([(1300, 347), (1500, 333), (1700, 323), (1900, 313), (2100, 300), (2300, 286), (2576, 268)], EX)
board = (EY < top - 1) & (EX > 850); brown = C(62, 29, 20); D = np.zeros_like(n)
bo = C(158, 88, 54) + (n - brown) * C(2.5, 2.7, 2.5) + field(120, 14, 21, 8)[..., None] * 3; co = n * C(2.7, 2.65, 2.3) + C(26, 26, 14); lo = n * C(2.15, 2.2, 2.15) + C(20, 26, 26)
post = (EY > c5 - 2) & (EY < run([(811, 940), (1000, 968), (1800, 1030), (2576, 1092)], EX) + 2); D = np.where(board[..., None], bo, np.where((EY < 600)[..., None], co, lo)); D = np.where(post[..., None], n * C(2.0, 2.05, 1.95) + C(20, 24, 20), D); D = np.where(((n[..., 1] > n[..., 0] * 1.8) & (n[..., 1] > 70))[..., None], n * C(2.2, 1.28, 1.35) + C(52, 24, 18), D)
s = ss(c3 + 2, c3 + 9, EY) * ss(c5 + 30, c5 + 4, EY) * .62 * (EY < 600); s = np.maximum(s, ss(top + 1, top + 3, EY) * ss(top + 12, top + 7, EY) * .3 * (EY < 600))          # in the cornice's own shade
s = np.where(post, .35, s); s = np.maximum(s, .62 * ((EY > 700) & ~post)); D = np.clip(D, 0, 255); D = D * (1 - s[..., None]) + D * COOL * s[..., None]
Image.fromarray(np.dstack([np.clip(np.round(D), 0, 250), L[..., 3]]).astype(np.uint8)).save(f'{OUT}/shell_day.webp', quality=84, method=6, exact=False)
for f in ('street_day', 'shell_day'): print(f, os.path.getsize(f'{OUT}/{f}.webp'))
if len(sys.argv) > 1: c = np.clip(D, 0, 255) * al + S * (1 - al); Image.fromarray(c.astype(np.uint8)).resize((CW // 2, CH // 2), Image.LANCZOS).save(sys.argv[1])
