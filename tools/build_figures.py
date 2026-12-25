"""Turns the painted figures into solid, riggable forms.

Each silhouette is inflated into a closed body whose outline is exactly the painted one, so from
the resting camera it is the painting, and from anywhere else it is a volume. Also builds one hand.

usage: python tools/build_figures.py <lama_fp32.onnx> [debug dir]
"""
from common import *
from skimage import measure
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve
from concurrent.futures import ThreadPoolExecutor

DBG = sys.argv[2] if len(sys.argv) > 2 else None
parts, blob, texs = {}, [], []

def pack(name, v, n, f, **meta):
    """positions int16/32 px, normals int8, indices uint32"""
    o = np.round(v.mean(0)); q = np.round((v - o) * 32).astype(np.int16)
    offs = []
    for arr in (np.pad(q, ((0, 0), (0, 1))), np.pad(np.round(n * 127).astype(np.int8), ((0, 0), (0, 1))), f.astype(np.uint32)):
        raw = arr.tobytes(); raw += b'\0' * (-len(raw) % 4); offs.append(sum(map(len, blob))); blob.append(raw)
    parts[name] = dict(origin=o.tolist(), verts=len(v), tris=len(f), at=offs, **meta)

def poisson(m, h):
    """solve lap(u) = -1 inside the mask, 0 outside; sqrt(u) is a lovely inflated profile"""
    ins = m > .5; idx = -np.ones(m.shape, int); idx[ins] = np.arange(ins.sum()); yy, xx = np.nonzero(ins); n = len(yy)
    R, C, D = [np.arange(n)], [np.arange(n)], [np.full(n, 4.)]
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        j = idx[np.clip(yy + dy, 0, m.shape[0]-1), np.clip(xx + dx, 0, m.shape[1]-1)]; k = j >= 0
        R.append(np.nonzero(k)[0]); C.append(j[k]); D.append(np.full(k.sum(), -1.))
    u = np.zeros(m.shape); u[ins] = spsolve(coo_matrix((np.concatenate(D), (np.concatenate(R), np.concatenate(C)))).tocsr(), np.full(n, h * h))
    return u

def inflate(name, mask, thick, z0=0., step=2., cap=60., relief=(), back=True, skull=None):
    """mask: 0..1 in painting pixels. thick: scale, or list of (x, y, scale) blended by distance."""
    ys, xs = np.nonzero(mask > .02); x0, x1, y0, y1 = xs.min() - 6, xs.max() + 7, ys.min() - 6, ys.max() + 7
    gx, gy = np.arange(x0, x1, step), np.arange(y0, y1, step); X, Y = np.meshgrid(gx, gy)
    m = ndi.map_coordinates(mask, [Y, X], order=1, mode='constant')
    u = poisson(m, step)
    # signed distance from the sub-pixel contour keeps the outline honest where u goes to zero
    big = cv2.resize(mask[y0:y1, x0:x1], None, fx=4, fy=4, interpolation=cv2.INTER_LINEAR) > .5
    sd = (ndi.distance_transform_edt(big) - ndi.distance_transform_edt(~big)) / 4
    d = ndi.map_coordinates(sd, [(Y - y0) * 4 + 1.5, (X - x0) * 4 + 1.5], order=1, mode='nearest')
    if np.isscalar(thick): T = thick
    else:
        w = np.array([1 / (((X - x)**2 + (Y - y)**2) / 900 + .15)**1.5 for x, y, _ in thick]); T = (w * np.array([t for *_, t in thick])[:, None, None]).sum(0) / w.sum(0)
    r = np.sqrt(np.maximum(u, 0) * 2) * T; r = cap * np.tanh(r / cap)
    if skull:                              # a head is as wide as a head even where its profile is narrow
        cx, cy, dx, dy, half, soft = skull; k = np.clip(((X - cx) * dx + (Y - cy) * dy) / 26 + .5, 0, 1); k = k * k * (3 - 2 * k)
        r = r * (1 - k) + k * half * np.sqrt(np.clip(1 - (1 - np.clip(d / soft, 0, 1))**2, 0, 1))
    near = np.clip(d / 5, 0, 1); lin = np.maximum(d, 0); h2 = np.where(d > 0, r * r * near + (1 - near) * np.minimum(r * r, lin * 9), d * 9)
    zs = np.arange(-cap - 4, cap + 4 + step, step * 1.25)
    F = h2[..., None] - zs[None, None]**2
    v, f, n, _ = measure.marching_cubes(F.astype(np.float32), 0, spacing=(step, step, step * 1.25), gradient_direction='ascent')
    p = np.stack([v[:, 1] + gx[0], v[:, 0] + gy[0], v[:, 2] + zs[0]], 1)
    for (rx, ry, rr, rz) in relief: p[:, 2] += np.where(p[:, 2] > 0, rz * np.exp(-((p[:, 0] - rx)**2 + (p[:, 1] - ry)**2) / rr**2), 0)
    # normals from geometry, smoothed; x right, y up, z to the viewer
    q = p * [1, -1, 1]; a, b, c = q[f[:, 0]], q[f[:, 1]], q[f[:, 2]]; fn = np.cross(b - a, c - a); vn = np.zeros_like(q)
    for i in range(3): np.add.at(vn, f[:, i], fn)
    vn /= np.linalg.norm(vn, axis=1, keepdims=True) + 1e-9
    if (vn[:, 2] * np.sign(p[:, 2])).mean() < 0: vn = -vn; f = f[:, ::-1]
    for _ in range(14):                    # iron out the voxel steps
        ac = vn.copy()
        for i in range(3): np.add.at(ac, f[:, i], vn[f[:, (i + 1) % 3]] + vn[f[:, (i + 2) % 3]])
        vn = ac / (np.linalg.norm(ac, axis=1, keepdims=True) + 1e-9)
    if not back:
        keep = (p[f][:, :, 2] > -5).any(1); f = f[keep]; used = np.unique(f); mp = np.zeros(len(p), int); mp[used] = np.arange(len(used)); p, vn, f = p[used], vn[used], mp[f]
    p[:, 2] += z0; pack(name, p, vn, f); return p

pool = ThreadPoolExecutor(4)
def tex(name, rgb, mask, box, alpha=False, inset=2):
    # colour is taken from 2px inside the outline, so no background travels with a moving figure
    x0, y0, x1, y1 = box; m_ = mask[y0:y1, x0:x1]; c = bleed(rgb[y0:y1, x0:x1], m_ if alpha else shrink(m_, inset).astype(np.float32))
    if alpha: c = np.dstack([c, mask[y0:y1, x0:x1] * 255])
    texs.append(pool.submit(Image.fromarray(np.round(np.clip(c, 0, 255)).astype(np.uint8)).save, f'{OUT}/{name}.webp', lossless=True, quality=40, exact=True))
    parts.setdefault('_tex', {})[name] = list(map(int, box))
def fill(img, m, box, grainy=True):
    r = lama(img, m, box); return grain(r, m) if grainy else r

# ------------------------------------------------------------------ you
inflate('you', M['player'], .62, cap=46, back=False)
tex('you', src, M['player'], (1306, 681, 1494, 1020))
tex('you_arm', src, M['parm'], (1425, 775, 1497, 900), True)
inflate('you_mug', M['pmug'], 1., step=1., cap=11, back=True); tex('you_mug', src, M['pmug'], (1464, 866, 1505, 912), inset=1)

# ------------------------------------------------------------------ the man: forearm comes away at the elbow
m_fore = poly(smooth([(1741,842),(1752,838),(1766,842),(1790,842),(1808,842),(1817,847),(1828,846),(1840,843),(1852,850),(1862,857),(1868,865),(1862,867),(1861,870),(1857,869),(1851,866),(1840,867),(1817,869),(1800,867),(1775,866),(1757,865),(1743,862),(1737,853)]))
m_body = np.maximum(M['man'], poly([(1702,857),(1713,838),(1850,838),(1856,857),(1856,888),(1702,888)])) * (1 - poly([(1854,845),(1880,845),(1880,900),(1857,900)]))
gone = np.maximum(m_fore, M['mmug']); g = np.maximum(grow(gone, 3), (poly([(1690,854),(1870,854),(1870,900),(1690,900)]) > .1).astype(np.uint8))
b = fill(bleed(src, np.clip(M['man'], 0, 1) * (1 - g)), g, (1700, 700, 1892, 892))
inflate('man', m_body, [(1805,725,.8),(1790,800,.55),(1735,800,.55),(1845,800,.5)], cap=40, back=False, relief=[(1822,748,6,5)])
tex('man', b, m_body, (1692, 672, 1884, 892))
fa = lama(src, grow(M['mmug'], 2), (1690, 780, 1882, 972)); inflate('man_arm', m_fore, .9, step=1.25, cap=14); tex('man_arm', fa, m_fore, (1730, 832, 1874, 876))
inflate('man_mug', M['mmug'], 1., step=1., cap=11); tex('man_mug', src, M['mmug'], (1754, 838, 1795, 876), inset=1)

# ------------------------------------------------------------------ the woman
w_rest = poly(smooth([(1861,850),(1868,845),(1880,843),(1892,848),(1905,850),(1918,848),(1935,845),(1951,841),(1960,836),(1972,838),(1970,848),(1966,857),(1962,861),(1935,863),(1910,865),(1896,864),(1870,863),(1862,858)]))
w_body = np.maximum(M['woman'] * (1 - poly([(1850,838),(1889,838),(1893,852),(1895,900),(1850,900)])), poly([(1893,850),(1968,850),(1966,884),(1893,884)]))
g = np.maximum(grow(M['whand'], 2), 0); b = fill(src, g, (1840, 690, 2032, 882))
low = (poly([(1886,860),(1975,860),(1975,890),(1886,890)]) > .1).astype(np.uint8); b2 = fill(bleed(b, M['woman'] * (1 - low)), low, (1840, 700, 2032, 892))
inflate('woman', w_body, [(1940,725,.8),(1935,800,.55),(1880,780,.6),(1985,780,.6),(1895,840,.9),(1970,840,.9)], cap=40, back=False, relief=[(1943,742,5,5)])
tex('woman', b2, w_body, (1868, 684, 1996, 890))
inflate('woman_rest', w_rest, .9, step=1.25, cap=11); tex('woman_rest', b, w_rest, (1856, 832, 1978, 870))
inflate('woman_hand', M['whand'], .9, step=1.25, cap=10); tex('woman_hand', src, M['whand'], (1888, 756, 1964, 870))

# ------------------------------------------------------------------ the soda jerk: arms off, and given a waist
torso = [(2064,765),(2068,755),(2075,743),(2080,744),(2105,750),(2138,761),(2130,772),(2121,783),(2120,794),(2131,799),(2150,803),(2175,815),(2198,826),(2208,838),(2222,852),(2232,868),(2243,888),(2255,910),(2263,930),(2274,960),(2282,990),(2286,1022),(2166,1022),(2150,988),(2134,955),(2121,926),(2111,902),(2103,880),(2097,858),(2093,838),(2087,828),(2080,824),(2067,826),(2064,818),(2066,812),(2060,806),(2062,801),(2052,800),(2058,790),(2057,784),(2062,770)]
j_body = poly(smooth(torso, 6))
narm = [(2108,866),(2113,850),(2128,842),(2150,840),(2166,846),(2172,856),(2160,874),(2146,892),(2136,910),(2130,923),(2068,923),(2078,915),(2083,904),(2089,888),(2091,862),(2090,838),(2098,842),(2104,858)]
j_arm = poly(smooth(narm)) * np.clip(M['jerk'] + 0, 0, 1)
hole = np.maximum(poly([(2098,850),(2126,846),(2150,844),(2168,850),(2170,862),(2156,884),(2142,906),(2134,930),(2060,930),(2080,880),(2090,846)]), 0)
g = ((hole > .1) | (np.mgrid[0:H, 0:W][0] > 921)).astype(np.uint8); g = (g * (grow(j_body, 8))).astype(np.uint8)
known = M['jerk'] * (1 - np.clip(hole * 3, 0, 1)) * (np.mgrid[0:H, 0:W][0] < 921)
# what the arms hid is painted from the form itself: same light, same six greens
ramp = np.array([[int(h[i:i+2], 16) for i in (1, 3, 5)] for h in ('#43685e', '#568774', '#769a7d', '#9cb394', '#c8d7a5', '#e8ecba')], np.float32)
bx = (2040, 730, 2300, 1030); mm = j_body[bx[1]:bx[3], bx[0]:bx[2]]; hh = np.sqrt(np.maximum(poisson(cv2.resize(mm, None, fx=.5, fy=.5), 2.), 0) * 2); hh = cv2.GaussianBlur(cv2.resize(hh.astype(np.float32), (mm.shape[1], mm.shape[0]), interpolation=cv2.INTER_CUBIC), (0, 0), 5)
gy_, gx_ = np.gradient(hh); nz = 1 / np.sqrt(gx_**2 + gy_**2 + 1); lx, ly, lz = np.array([-.12, .93, .34]) / np.linalg.norm([-.12, .93, .34])
yy_, xx_ = np.mgrid[bx[1]:bx[3], bx[0]:bx[2]]; ax_ = ((xx_ - 2120) * .56 + (yy_ - 820) * .83) / 190          # 0 at the collar, 1 at the hip
v = np.clip(.5 + .5 * (-gx_ * lx + gy_ * ly + lz) * nz, 0, 1)**1.5 * (1 - .25 * np.clip(ax_, 0, 1))
mb_ = (mm > .5).astype(np.float32); v = cv2.GaussianBlur(v * mb_, (0, 0), 15) / (cv2.GaussianBlur(mb_, (0, 0), 15) + 1e-3)      # light rolls off slowly over cloth
# folds pulled from the armpit and the waist, laid in the way he lays them: a dark drag with a light one beside it
fo = np.zeros(v.shape, np.float32)
for (p0, p1, p2, wd, st_) in (((2150,868),(2150,905),(2176,950),4.5,-.16), ((2157,868),(2160,905),(2186,946),4,.10), ((2128,872),(2132,915),(2160,965),4,-.12), ((2134,872),(2140,912),(2168,960),3.5,.08), ((2112,872),(2122,915),(2150,975),3,-.09), ((2190,955),(2215,965),(2262,955),5,-.12), ((2192,964),(2217,974),(2264,964),4,.08), ((2106,858),(2116,900),(2142,950),2.5,.10)):
    q_ = np.linspace(0, 1, 60)[:, None]; pl = (1-q_)**2*np.array(p0) + 2*q_*(1-q_)*np.array(p1) + q_**2*np.array(p2) - [bx[0], bx[1]]; l_m = np.zeros(v.shape, np.float32)
    for a0, a1, t0 in zip(pl[:-1], pl[1:], q_[:-1, 0]): cv2.line(l_m, tuple(int(k) for k in a0), tuple(int(k) for k in a1), float(np.sin(np.pi * min(1, t0 * .85 + .12))), int(wd))
    fo += cv2.GaussianBlur(l_m, (0, 0), wd * .55) * st_
v = np.clip(v + fo, 0, 1)
rs = np.random.default_rng(4); br = cv2.GaussianBlur(rs.normal(0, 1, v.shape).astype(np.float32), (0, 0), sigmaX=2.2, sigmaY=9); br2 = cv2.GaussianBlur(rs.normal(0, 1, v.shape).astype(np.float32), (0, 0), 14); v = v + br / br.std() * .022 + br2 / br2.std() * .014
t_ = np.clip(v, 0, .999) * 5; i_ = t_.astype(int); f_ = np.clip((t_ - i_ - .12) / .76, 0, 1)[..., None]; f_ = f_ * f_ * (3 - 2 * f_); pt = ramp[i_] * (1 - f_) + ramp[i_ + 1] * f_
# solve for it: keep the form's shading, but meet the painted jacket exactly along every shared edge
def heal(img, hole_, body_, guide, box, tie=None):
    x0, y0, x1, y1 = box; h_ = (hole_[y0:y1, x0:x1] > 0) & (body_[y0:y1, x0:x1] > .02); kn = (~h_) & (body_[y0:y1, x0:x1] > .6); kn = kn if tie is None else kn & (tie[y0:y1, x0:x1] > .5); c = img[y0:y1, x0:x1].copy(); idx = -np.ones(h_.shape, int); idx[h_] = np.arange(h_.sum()); Y_, X_ = np.nonzero(h_); n = len(Y_)
    diag = np.full(n, 1e-4); rhs = guide[Y_, X_] * 1e-4; R, C_, D_ = [], [], []
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        y2, x2 = np.clip(Y_ + dy, 0, h_.shape[0]-1), np.clip(X_ + dx, 0, h_.shape[1]-1); j = idx[y2, x2]; inn = j >= 0; k = kn[y2, x2] & ~inn; use = inn | k
        diag += use; rhs += (guide[Y_, X_] - guide[y2, x2]) * use[:, None] + c[y2, x2] * k[:, None]; R.append(np.nonzero(inn)[0]); C_.append(j[inn]); D_.append(np.full(inn.sum(), -1.))
    A = coo_matrix((np.concatenate([diag] + D_), (np.concatenate([np.arange(n)] + R), np.concatenate([np.arange(n)] + C_)))).tocsc()
    from scipy.sparse.linalg import splu
    lu = splu(A); c[Y_, X_] = np.stack([lu.solve(rhs[:, i].astype(float)) for i in range(3)], 1); out = img.copy(); out[y0:y1, x0:x1] = np.clip(c, 0, 255); return out
def brushwork(ok, seed, n=128, p_=26, sig=4.):       # quilt random scraps of the painted cloth into a detail map with no visible repeat
    inner = cv2.erode((ok > .98).astype(np.uint8), np.ones((p_ + 5, p_ + 5), np.uint8)); ys_, xs_ = np.nonzero(inner); d_ = src - np.stack([cv2.GaussianBlur(src[..., i], (0, 0), sig) for i in range(3)], -1); l_ = d_.mean(-1, keepdims=True); d_ = l_ + (d_ - l_) * .5
    r_ = np.random.default_rng(seed); acc, ww = np.zeros((n, n, 3)), np.zeros((n, n, 1)); w1 = np.sin(np.pi * (np.arange(p_) + .5) / p_)**1.5; w2 = (w1[:, None] * w1[None])[..., None]
    for y in range(0, n, 9):
        for x in range(0, n, 9):
            k_ = r_.integers(len(ys_)); yy2 = (y + r_.integers(-4, 5) + np.arange(p_)) % n; xx2 = (x + r_.integers(-4, 5) + np.arange(p_)) % n; q_ = d_[ys_[k_]-p_//2:ys_[k_]+p_//2, xs_[k_]-p_//2:xs_[k_]+p_//2]; acc[np.ix_(yy2, xx2)] += q_ * w2; ww[np.ix_(yy2, xx2)] += w2**2
    return np.clip(acc / np.sqrt(ww + 1e-6), -24, 24)
white_ = brushwork(M['jerk'] * (np.mgrid[0:H, 0:W][1] > 2128) * (np.mgrid[0:H, 0:W][0] > 806) * (np.mgrid[0:H, 0:W][0] < 905), 1); suit_ = brushwork(M['player'] * (np.mgrid[0:H, 0:W][0] > 776) * (np.mgrid[0:H, 0:W][0] < 940) * (np.mgrid[0:H, 0:W][1] < 1428), 2)
old = grow(hole, 3).astype(bool) | (np.mgrid[0:H, 0:W][0] > 918)
lay = lambda t, m_: np.tile(t, (H // t.shape[0] + 1, W // t.shape[1] + 1, 1))[:H, :W] * cv2.GaussianBlur(m_.astype(np.float32), (0, 0), 2)[..., None]
b = np.clip(heal(bleed(src, known), old, j_body, pt, bx) + lay(white_, old), 0, 255)
# a second jacket, for when he moves: no shadow left behind by arms that are no longer there
gone_ = poly(smooth([(2088,852),(2100,853),(2113,864),(2121,858),(2127,847),(2146,846),(2170,851),(2186,864),(2200,884),(2208,904),(2212,921),(2300,921),(2300,1040),(2090,1040),(2060,900)])) > .5
keep_ = M['jerk'] * (1 - gone_) * (np.mgrid[0:H, 0:W][0] < 921); lum_ = cv2.GaussianBlur(src.mean(-1), (0, 0), 1.5)
base = bleed(src, keep_); b2 = heal(base, gone_, j_body, pt, bx, tie=(lum_ > 112) * keep_)
# ease the last pixels of the join together
sm_ = cv2.GaussianBlur(gone_.astype(np.float32), (0, 0), 2.2)[..., None]; soft_ = cv2.GaussianBlur(b2, (0, 0), 2.0); rim_ = 4 * sm_ * (1 - sm_) * (np.mgrid[0:H, 0:W][1] > 2124)[..., None]; b2 = b2 * (1 - rim_) + soft_ * rim_
b2 = np.clip(b2 + lay(white_, gone_) * .8, 0, 255)
for n_, t_i in (('swatch_white', white_), ('swatch_suit', suit_)):
    Image.fromarray(np.clip(np.round(t_i + 127.5), 0, 255).astype(np.uint8)).save(f'{OUT}/{n_}.webp', lossless=True); parts.setdefault('_tex', {})[n_] = [0, 0, t_i.shape[1], t_i.shape[0]]
inflate('jerk', j_body, [(2095,785,.78),(2110,825,.62),(2150,840,1.15),(2190,870,1.),(2235,960,.8)], cap=46, step=2.2, skull=(2112, 812, -.75, -.65, 28, 24))
tex('jerk', b, j_body, (2046, 736, 2292, 1026)); tex('jerk_clean', b2, j_body, (2046, 736, 2292, 1026), inset=3); tex('jerk_arm', src, j_arm, (2060, 832, 2180, 928), True)
tex('tumbler', src, poly([(1920,897),(1930,895),(1940,898),(1939,924),(1930,928),(1921,924)], blur=.8), (1914, 890, 1946, 932), True)

# the painting itself along every outline, laid over the figures until they first move
for n, ms, box in (('edge_pair', [M['man'], M['woman'], M['mmug']], (1690, 676, 2004, 884)), ('edge_jerk', [M['jerk'], poly([(1920,897),(1940,897),(1940,928),(1920,928)])], (1908, 734, 2274, 938)), ('edge_you', [M['player'], M['parm'], M['pmug']], (1306, 684, 1506, 1016))):
    u = np.maximum.reduce(ms); inner = grow(np.maximum.reduce([cv2.morphologyEx(m, cv2.MORPH_GRADIENT, np.ones((3, 3))) for m in ms]), 5) * grow(u, 6)
    if n == 'edge_jerk': inner = np.maximum(inner, grow(ms[1], 6)); 
    tex(n, src, cv2.GaussianBlur(np.maximum(inner, 0).astype(np.float32), (0, 0), 1), box, True)

# ------------------------------------------------------------------ one right hand. x to the fingertips, y to the thumb, z out of the back
cap_ = lambda P, a, b, ra, rb: (lambda t: np.linalg.norm(P - (np.array(a) + t[..., None] * (np.array(b) - np.array(a))), axis=-1) - (ra + (rb - ra) * t))(np.clip(((P - np.array(a)) @ (np.array(b) - np.array(a))) / ((np.array(b) - np.array(a)) @ (np.array(b) - np.array(a))), 0, 1))
smin = lambda a, b, k: (lambda h: b + (a - b) * h - k * h * (1 - h))(np.clip(.5 + .5 * (b - a) / k, 0, 1))
st = .0165; ax = [np.arange(-.2, 1.08, st), np.arange(-.3, .47, st), np.arange(-.17, .14, st)]
P = np.stack(np.meshgrid(*ax, indexing='ij'), -1)
K = [((.50, .145, .0), .41, 5, .050, .037), ((.515, .048, .010), .47, .5, .052, .038), ((.495, -.050, .004), .43, -4, .049, .036), ((.455, -.140, -.012), .33, -9, .043, .031)]
bones = [((-.12, 0, 0), (.45, 0, 0))]; seg_d = []
wrist = cap_(P * [1, 1, 1.35], (-.11, 0, 0), (.06, 0, 0), .098, .098)
palm = wrist; mus = cap_(P, (.12, .10, -.035), (.30, .17, -.035), .075, .055)
for (k, *_), wy in zip(K, (.055, .02, -.02, -.055)): palm = smin(palm, cap_(P, (.05, wy, 0), k, .070, .058), .05)
palm = smin(palm, mus, .05); hand = palm; segs = [palm]
for k, L, deg, r0, r1 in K:
    d = np.array([np.cos(np.radians(deg)), np.sin(np.radians(deg)), 0]); a = np.array(k); fs = None; rr = np.linspace(r0, r1, 4)
    for i, q in enumerate((.47, .30, .23)):
        e = a + d * L * q; bones.append((tuple(a), tuple(e))); s_ = cap_(P, a, e, rr[i], rr[i+1]); segs.append(s_); fs = s_ if fs is None else np.minimum(fs, s_); a = e
    hand = smin(hand, fs, .022)
T_ = [(.12, .10, -.03), (.29, .235, -.055), (.42, .315, -.06), (.53, .36, -.055)]; tr = [.066, .053, .046, .036]; fs = None
for i in range(3): bones.append((T_[i], T_[i+1])); s_ = cap_(P, T_[i], T_[i+1], tr[i], tr[i+1]); segs.append(s_); fs = s_ if fs is None else np.minimum(fs, s_)
hand = smin(hand, fs, .035)
v, f, n, _ = measure.marching_cubes(-hand.astype(np.float32), 0, spacing=(st,) * 3, gradient_direction='ascent'); gi = v / st; v = v + [a[0] for a in ax]
D = np.stack([ndi.map_coordinates(s_, gi.T, order=1) for s_ in segs], 1); wgt = np.exp(-np.maximum(D - D.min(1, keepdims=True), 0) / .016)
# a finger never pulls on its neighbour
fam = np.array([0] + [1]*3 + [2]*3 + [3]*3 + [4]*3 + [5]*3); own = fam[1:][D[:, 1:].argmin(1)]; wgt *= (fam[None] == 0) | (fam[None] == own[:, None])
top = np.argsort(-wgt, 1)[:, :4]; tw = np.take_along_axis(wgt, top, 1); tw /= tw.sum(1, keepdims=True)
a, b_, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]; fn = np.cross(b_ - a, c - a); vn = np.zeros_like(v)
for i in range(3): np.add.at(vn, f[:, i], fn)
vn /= np.linalg.norm(vn, axis=1, keepdims=True) + 1e-9
if (vn * (v - v.mean(0))).sum(1).mean() < 0: vn = -vn; f = f[:, ::-1]
q = np.round(v * 20000).astype(np.int16); offs = []
for arr in (np.pad(q, ((0, 0), (0, 1))), np.pad(np.round(vn * 127).astype(np.int8), ((0, 0), (0, 1))), f.astype(np.uint32), top.astype(np.uint8), np.round(tw * 255).astype(np.uint8)):
    raw = arr.tobytes(); raw += b'\0' * (-len(raw) % 4); offs.append(sum(map(len, blob))); blob.append(raw)
parts['hand'] = dict(verts=len(v), tris=len(f), at=offs, bones=[[list(map(float, a)), list(map(float, b))] for a, b in bones])

[t.result() for t in texs]
open(f'{OUT}/figures.bin', 'wb').write(b''.join(blob)); json.dump(parts, open(f'{OUT}/figures.json', 'w'))
print({k: (p['verts'], p['tris']) for k, p in parts.items() if k != '_tex'}, 'bin %.2f MB' % (sum(map(len, blob)) / 1e6))
if DBG:
    ims = [Image.open(f'{OUT}/{n}.webp').convert('RGB') for n in ('jerk', 'jerk_clean', 'man', 'woman', 'man_arm', 'jerk_arm', 'you')]
    c = Image.new('RGB', (1500, 1250), (90, 0, 90)); x = y = hh = 0
    for im in ims:
        im = im.resize((im.width * 2, im.height * 2), 3)
        if x + im.width > 1500: x, y, hh = 0, y + hh + 6, 0
        c.paste(im, (x, y)); x += im.width + 6; hh = max(hh, im.height)
    c.save(DBG + '/figs.png')
