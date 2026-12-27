"""Paints what lies outside Hopper's frame, without mirrors.

Nothing here is a reflection. Every band of the picture (cornice, wall, counter, kerb...) runs on along the line it
already follows; its colour comes from where it left the canvas and its brushwork is quilted, patch by patch, from the
same band elsewhere. Things that repeat in the picture (stools, bulkhead panels, windows) go where the next one is due.
"""
from common import *

EX, EY = np.meshgrid(np.arange(CW, dtype=np.float32) - PX, np.arange(CH, dtype=np.float32) - PY)
ss = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
def G(im, s, sy=None): return cv2.GaussianBlur(im.astype(np.float32), (0, 0), sigmaX=max(s, .01), sigmaY=max(s if sy is None else sy, .01), borderType=cv2.BORDER_REPLICATE)
def nblur(im, m, s, sy=None):
    """blur that only listens to the pixels in m"""
    m = m.astype(np.float32); w = G(m, s, sy); return G(im * m[..., None], s, sy) / np.maximum(w, 1e-4)[..., None], w
def wobble(n, s, amp, seed): r = ndi.gaussian_filter1d(np.random.default_rng(seed).normal(0, 1, n + 400), s)[200:200+n]; return (r / (r.std() + 1e-6) * amp).astype(np.float32)

# ------------------------------------------------------------------ quilting
def cut(err):
    """cheapest seam down an error strip: True where the old paint stays"""
    h, w = err.shape; c = err.copy(); 
    for i in range(1, h):
        p = np.pad(c[i-1], 1, constant_values=1e18); c[i] += np.minimum(np.minimum(p[:-2], p[1:-1]), p[2:])
    k = int(c[-1].argmin()); r = np.zeros((h, w), bool)
    for i in range(h - 1, -1, -1):
        r[i, :k] = True
        if i: a = max(k - 1, 0); k = a + int(c[i-1, a:k+2].argmin())
    return r
def quilt(T, known, todo, S, ok, ps=64, ov=18, ytol=None, seed=1, tries=140, dy=0):
    """fill todo in T with patches of S (where ok), matching whatever is already there; ytol keeps patches in their own row"""
    rng = np.random.default_rng(seed); T = T.copy(); F = known.copy(); syn = np.zeros_like(known); H_, W_ = todo.shape; h, w = S.shape[:2]; n = ps + ov
    I = np.pad(np.cumsum(np.cumsum((~ok).astype(np.int64), 0), 1), ((1, 0), (1, 0))); bad = I[n:, n:] - I[:-n, n:] - I[n:, :-n] + I[:-n, :-n]
    cy, cx = np.where(bad <= n * n * .01); used = {}
    if not todo.any(): return T
    ys, xs = np.where(todo)
    # walk outwards from the canvas so every patch has a neighbour to match
    blocks = [(by, bx) for by in range(ys.min() - ov, ys.max() + 1, ps) for bx in range(xs.min() - ov, xs.max() + 1, ps) if todo[max(by,0):by+n, max(bx,0):bx+n].any()]
    d = ndi.distance_transform_edt(~known) if known.any() else np.zeros(todo.shape); blocks.sort(key=lambda b: d[min(max(b[0]+n//2, 0), H_-1), min(max(b[1]+n//2, 0), W_-1)])
    for by, bx in blocks:
        y0, x0 = min(max(by, 0), H_ - n), min(max(bx, 0), W_ - n); t = T[y0:y0+n, x0:x0+n]; f = F[y0:y0+n, x0:x0+n]; k = known[y0:y0+n, x0:x0+n]; sy = syn[y0:y0+n, x0:x0+n]
        if not (todo[y0:y0+n, x0:x0+n] & ~f).any(): continue
        if ytol is None: c = rng.integers(0, len(cy), tries)
        else:
            tol = ytol
            while True:
                near = np.where(np.abs(cy - y0 - dy) <= tol)[0]
                if len(near) > 12: break
                tol = tol * 2 + 1
                if tol > 4000: raise RuntimeError('no source')
            c = near[rng.integers(0, len(near), tries)]
        best = []
        for q in c:
            p = S[cy[q]:cy[q]+n, cx[q]:cx[q]+n]; e = (((p - t) ** 2).sum(2) * f).sum() / max(f.sum(), 1) if f.any() else rng.random()
            best.append(e * (1 + .35 * used.get((cy[q] // 24, cx[q] // 24), 0)))
        q = c[int(np.argmin(best))]; u = (cy[q] // 24, cx[q] // 24); used[u] = used.get(u, 0) + 1; p = S[cy[q]:cy[q]+n, cx[q]:cx[q]+n]
        keep = k.copy(); e = ((p - t) ** 2).sum(2) + (~f) * 0.
        def side(E, M):  # overlap with earlier patches on one side
            return cut(E[:, :ov]) if M[:, :ov].mean() > .6 else None
        for r in range(4):
            c_ = side(np.rot90(e, r), np.rot90(sy, r))
            if c_ is not None: m = np.zeros((n, n), bool); m[:, :ov] = c_; keep |= np.rot90(m, -r) & sy
        a = G((~keep).astype(np.float32), 1.2) * ~k; a = np.where(f, a, 1.)[..., None]
        T[y0:y0+n, x0:x0+n] = t * (1 - a) + p * a; F[y0:y0+n, x0:x0+n] = True; syn[y0:y0+n, x0:x0+n] |= ~k
    return T

# ------------------------------------------------------------------ straightening: every band becomes a set of level rows
class Bands:
    """lines: each a list of (x, y) along an edge in the picture, top to bottom; they run on at their final slope"""
    def __init__(s, lines, x0, x1, at, k=1.):
        s.x0, s.x1 = x0, x1; xs = np.arange(x0, x1, dtype=np.float32); s.Y = np.stack([s.run(l, xs) for l in lines])      # line, column
        ref = np.array([s.run(l, np.array([at], np.float32))[0] for l in lines]); s.v = np.concatenate([[0], np.cumsum(np.maximum(np.diff(ref), 4) * k)]); s.h = int(s.v[-1]) + 1
    @staticmethod
    def run(l, x):
        px, py = np.array(l, np.float32).T; y = np.interp(x, px, py); a = (py[1] - py[0]) / (px[1] - px[0]); b = (py[-1] - py[-2]) / (px[-1] - px[-2])
        return np.where(x < px[0], py[0] + (x - px[0]) * a, np.where(x > px[-1], py[-1] + (x - px[-1]) * b, y)).astype(np.float32)
    def line(s, i): return s.Y[i]
    def flat(s, img, ox=0, oy=0, mode=cv2.INTER_LINEAR):
        """img's pixel (0,0) is painting point (-ox,-oy)"""
        r = np.arange(s.h); my = np.stack([np.interp(r, s.v, s.Y[:, j]) for j in range(s.x1 - s.x0)], 1).astype(np.float32); mx = np.broadcast_to(np.arange(s.x0, s.x1, dtype=np.float32), my.shape)
        return cv2.remap(img, np.ascontiguousarray(mx + ox), my + oy, mode, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    def lay(s, R, out):
        """put straightened paint back on the big canvas"""
        X0 = s.x0 + PX; n = s.x1 - s.x0; yy = np.arange(CH) - PY; mv = np.stack([np.interp(yy, s.Y[:, j], s.v, left=-9, right=-9) for j in range(n)], 1).astype(np.float32)
        im = cv2.remap(R.astype(np.float32), np.broadcast_to(np.arange(n, dtype=np.float32), mv.shape).copy(), np.maximum(mv, 0), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        m = mv >= 0; out[:, X0:X0+n][m] = im[m]; return m
def run_on(R, K, side=1, near=50, far=420, span=320, soft=26):
    """colour of each level row carried on past the last known pixel, easing from how it looked at the edge to how it looks on the whole"""
    if side < 0: return run_on(R[:, ::-1], K[:, ::-1], 1, near, far, span, soft)[:, ::-1]
    h, w = K.shape; L = np.zeros_like(R); u = np.arange(w)
    for i in range(h):
        k = np.where(K[i])[0]
        if not len(k): continue
        e = k[-1]; a = R[i, k[k > e - near]].mean(0); b = np.median(R[i, k[k > e - far]], 0); t = ss(0, span, u - e)[:, None] * .8; L[i] = a * (1 - t) + b * t
    has = K.any(1); 
    if not has.all(): idx = ndi.distance_transform_edt(~has, return_distances=False, return_indices=True)[0]; L = L[idx]
    return L
def rowdetail(R, K, s=26):
    """brushwork left when a row's own slow colour is taken out"""
    b, w = nblur(R, K, s, .01); return np.where(K[..., None], R - b, 0)

def on_canvas(img): c = np.zeros((CH, CW, 3), np.float32); c[PY:PY+H, PX:PX+W] = img; return c
INSIDE = (EX >= 0) & (EX < W) & (EY >= 0) & (EY < H)

# ================================================================== the diner's own long side
CORNICE = [[(1200,60),(1290,47),(1350,38),(1400,26),(1500,8),(1560,-2),(1700,-28),(1900,-66),(2100,-107),(2300,-152),(2576,-218)],         # top of the sign
           [(1300,163),(1500,133),(1700,106),(1900,77),(2100,46),(2300,10),(2576,-42)],                                                      # sign meets cornice
           [(1300,203),(1500,160),(1700,140),(1900,118),(2100,88),(2300,58),(2500,28),(2576,14)],
           [(1300,240),(1500,221),(1700,202),(1900,180),(2100,155),(2300,129),(2500,103),(2576,94)],
           [(1300,262),(1500,250),(1700,236),(1900,221),(2100,200),(2300,181),(2500,162),(2576,153)],
           [(1300,347),(1500,333),(1700,323),(1900,313),(2100,300),(2300,286),(2500,273),(2576,268)],
           [(1300,375),(1500,361),(1700,351),(1900,341),(2100,328),(2300,314),(2500,301),(2576,296)]]
BULKHEAD = [[(1500,994),(1700,1012),(1900,1028),(2100,1043),(2300,1064),(2500,1080),(2576,1086)],
            [(1500,1038),(1700,1056),(1900,1073),(2100,1092),(2300,1108),(2500,1123),(2576,1130)],                                          # foot of the sill
            [(1500,1135),(1700,1152),(1900,1175),(2100,1200),(2300,1230),(2500,1258),(2576,1269)],                                          # top of the panels
            [(1500,1265),(1700,1290),(1900,1325),(2100,1360),(2300,1395),(2576,1444)],                                                       # base
            [(1300,1275),(1500,1313),(1700,1345),(1900,1385),(2000,1404),(2100,1424),(2300,1464),(2576,1519)]]                               # pavement
FOOT = [(800,1125),(1000,1186),(1200,1235)] + BULKHEAD[4]
def shell(nosig, hull):
    out = on_canvas(nosig); known = INSIDE & (hull > .98)
    # --- sign and cornice
    B = Bands(CORNICE, 1300, CW - PX, 2576); R = B.flat(out, PX, PY); K = B.flat(known.astype(np.float32), PX, PY) > .99
    b1 = int(B.v[1]); rows = np.arange(B.h)[:, None]; u = np.arange(B.x0, B.x1)[None]
    lum_ = R.mean(2); med = np.array([np.median(lum_[i][K[i]]) if K[i].any() else 0 for i in range(B.h)])[:, None]
    letters = grow(((rows < b1 - 3) & K & (np.abs(lum_ - med) > 5)).astype(np.float32), 3) > 0
    L = run_on(R, K & ~letters)
    board = np.median(R[:b1-4][K[:b1-4] & ~letters[:b1-4]], 0); f = np.linspace(-1, 1, b1)[:, None, None]
    L[:b1-2] = (board * (1 + .05 * f))[:b1-2]
    L = G(L, 3, .6)
    D = rowdetail(R, K); ok = K & (rows > b1 + 2) & ~((u > 2195) & (u < 2325) & (rows > B.v[4] - 12)) & ~((u > 1790) & (u < 1945) & (rows > B.v[4] - 6)) & (rows < B.v[5] - 2)
    T = np.where(K[..., None], D, 0); todo = ~K & (rows >= b1 - 2)
    Q = quilt(T, K & (rows >= b1 - 2), todo, D, ok, 40, 12, 2, seed=4)
    # the sign's own brushwork comes from the only other plain brown in the picture, the bench across the street
    bench = nosig[772:838, 118:366]; bd = bench - G(bench, 14); q = quilt(np.zeros((b1, K.shape[1], 3), np.float32), np.zeros((b1, K.shape[1]), bool), np.ones((b1, K.shape[1]), bool), bd, np.ones(bd.shape[:2], bool), 40, 12, None, 5); Q[:b1-2] = np.where(K[:b1-2, :, None], Q[:b1-2], q[:b1-2] * 1.1)
    # lettering that Hopper let run off the top of the canvas is not sliced: its strokes thin out
    fade = np.zeros_like(L)
    for j in range(K.shape[1]):
        k = np.where(K[:b1, j])[0]
        if len(k) and k[0] > 2: e = k[0]; d = R[e:e+4, j].mean(0) - L[e, j]; fade[:e, j] = d * np.exp(-(e - np.arange(e)) / 9.)[:, None]
    fade = G(fade, 1.2)
    # one of the long dark stains on the lower fascia, where the next would fall
    P = np.clip(L + Q + fade, 0, 255)
    st = ((u - 2745) / 46.) ** 2 + ((rows - B.v[4] - 38) / 34.) ** 2; P *= (1 - .20 * np.exp(-st * 1.3) * ss(B.v[4], B.v[4] + 14, rows) * ss(B.v[5] - 2, B.v[5] - 22, rows))[..., None]
    P = np.where(K[..., None], R, P); B.lay(P, out)
    # --- sill, panels, base: the next panel starts one panel further on
    B = Bands(BULKHEAD, 1500, CW - PX, 2576); R = B.flat(out, PX, PY); K = B.flat((INSIDE & (EY < H - 1)).astype(np.float32), PX, PY) > .99; rows = np.arange(B.h)[:, None]; u = np.arange(B.x0, B.x1)[None]
    F = K.copy(); P = R.copy(); post = (u > 2322) & (u < 2378) & (rows < B.v[1] + 14)              # the window post and its shadow are not repeated
    for s in (484, 968):
        S = np.roll(P, s, 1); m = np.roll(F & ~post, s, 1); m[:, :s] = False; m &= ~F; P[m] = S[m]; F |= m
    miss = ~F; L = run_on(R, K); P = np.where(miss[..., None], L + quilt(np.zeros_like(P), np.zeros_like(K), miss, rowdetail(R, K), K & ~post, 32, 10, 2, seed=8), P)
    e = run_on(R, K, near=36, span=1e6); e2 = np.zeros_like(P); src_ = np.zeros_like(K)            # tone leaves the canvas exactly as it was, then settles
    for i in range(B.h):
        k = np.where(K[i])[0][-1]; a = P[i, k+1:k+37].mean(0); e2[i] = a; d = np.arange(P.shape[1]) - k; P[i] += ((G(e, .01, 3)[i, k] - a) * np.exp(-np.maximum(d, 0) / 150.)[:, None]) * (d > 0)[:, None]
    top_ = rows < B.v[1] + 5; sl = G(run_on(R, K & ~post, near=60, far=190), 1, .4) + quilt(np.zeros_like(P), np.zeros_like(K), top_ & ~K, rowdetail(R, K), K & ~post & (u > 2050), 20, 7, 1, seed=9); a = ss(B.v[1] + 5, B.v[1] - 3, rows)[..., None]; P = np.where(K[..., None], P, P * (1 - a) + sl * a)
    P *= 1 - .10 * ss(2576, 3000, u)[..., None]
    P = np.where(K[..., None], R, P); Q = out.copy(); B.lay(P, Q); m = (EY >= B.run(BULKHEAD[0], EX)) ; out = np.where((m & (EX > 1500) & ~INSIDE)[..., None], Q, out)
    return np.clip(out, 0, 255)

# ================================================================== inside, past the door
def inside_diner(img, ps=48):
    """the side wall comes on towards us, plain; the two counters run on under it"""
    out = on_canvas(img)
    # --- wall
    x0, x1 = 2350, CW - PX; todo = (EX >= W) & (EY > 200) & (EY < 960); X, Y = EX, EY
    ceil = 281 - .058 * (X - 2576); slant = 283 - .25 * (X - 2576)
    ok = INSIDE & (X > 2358) & (Y > slant + 14) & (Y < 868 + .1 * (X - 2400)) & ~((X > 2414) & (X < 2549) & (Y > 505)) & ~((X < 2412) & (Y > 612))
    lo, _ = nblur(out, ok, 16); D = (out - lo) * ok[..., None]
    col = out[:, PX+2551:PX+2573].mean(1); col[:PY+300] = col[PY+300:PY+312].mean(0); col[PY+884:] = col[PY+868:PY+880].mean(0); col = G(col[:, None], .01, 22)[:, 0]
    sub = (slice(PY + 200, PY + 960), slice(PX + 2350, CW)); q = quilt(D[sub], ok[sub], todo[sub], D[sub], ok[sub], ps, 14, None, seed=11)
    t = ss(2576, 2960, X)[sub][..., None]; big = G(np.random.default_rng(12).normal(0, 1, t.shape[:2]).astype(np.float32), 46, 70); big = big / big.std() * 2.2
    wall = col[PY+200:PY+960][:, None] * (1 - t * np.array([.085, .07, .10], np.float32)) + q + (big * ss(2576, 2660, X[sub]))[..., None]
    m = todo[sub]; o = out[sub]; o[m] = wall[m]
    o = out[PY+960:, PX+W:]; o[:] = np.array([52, 24, 16]); 
    # soffit
    a = (ss(ceil + .8, ceil - .8, Y) * (X >= W))[..., None]; sof = out[PY+268:PY+280, PX+2520:PX+2574].mean((0, 1)); out = out * (1 - a) + (sof + (EY[..., None] - ceil[..., None]) * .25) * a
    a = (np.exp(-np.maximum(Y - ceil, 0) / 5.) * (X >= W) * .10)[..., None]; out = out * (1 - a)
    # --- the counters
    C = Bands([[(2400,873),(2540,889),(2576,893)], [(2400,894),(2500,907),(2576,915)], [(2330,929),(2576,940)], [(2330,955.5),(2576,966)], [(2360,1011),(2576,1024)], [(2300,1088),(2576,1111)]], 1950, CW - PX, 2576, 1.)
    C.Y[1] = np.minimum(C.Y[1], C.Y[2] - .5); C.Y[0] = np.minimum(C.Y[0], C.Y[1] - .5)
    R = C.flat(out, PX, PY); K = C.flat(INSIDE.astype(np.float32), PX, PY) > .99; rows = np.arange(C.h)[:, None]; u = np.arange(C.x0, C.x1)[None]
    L = G(run_on(R, K, near=44, far=160), 2, .01); D = rowdetail(R, K); ok = K & (((rows < C.v[2]) & (u > 2408)) | ((rows >= C.v[2]) & (u > 2100)))
    # stools out of the way first, then panels one period on, then the stools where they are due
    st_at = [(1995, 1031, 50, 19), (2212, 1047, 56, 22), (2440, 1066, 54, 22)]
    f = img.copy(); mk = np.zeros((H, W), np.uint8)
    for x, y, rx, ry in st_at: cv2.ellipse(mk, (x, y), (rx, ry), 4, 0, 360, 1, -1)
    f = lama(f, mk, (1880, 850, 2392, 1362)); f = grain(lama(f, mk, (2064, 850, 2576, 1362)), mk)
    Rf = C.flat(on_canvas(f), PX, PY); s = 568; P = L + quilt(np.where(K[..., None], D, 0), K, ~K, D, ok, 24, 8, 2, seed=14)
    shift = np.roll(Rf, s, 1); a = (ss(C.v[3] + 1, C.v[3] + 5, rows) * (u >= W))[..., None]
    for i in range(int(C.v[3]), C.h): c = Rf[i, W-40-C.x0:W-C.x0].mean(0) - shift[i, W-C.x0:W+40-C.x0].mean(0); shift[i] += c * np.exp(-np.maximum(np.arange(shift.shape[1]) - (W - C.x0), 0) / 90.)[:, None]
    P = P * (1 - a) + shift * a; P *= 1 - .08 * ss(2576, 2960, u)[..., None]; P = np.where(K[..., None], R, P); Q = out.copy(); C.lay(P, Q)
    out = np.where(((X >= W) & (Y >= 893 + .114 * (X - 2576) - 1))[..., None], Q, out)
    e = C.x0; yb = np.interp(X, np.arange(C.x0, C.x1), C.Y[0]); a = (np.exp(-np.abs(Y - yb) / 1.2) * .25 * (X >= W))[..., None]; out = out * (1 - a) + np.array([86, 40, 24], np.float32) * a
    for (i, tx, ty, k) in ((1, 2684, 1085, 1.04), (0, 2938, 1107, 1.13)):
        x, y, rx, ry = st_at[i]; m = np.zeros((H, W), np.float32); cv2.ellipse(m, (x, y), (rx - 7, ry - 5), 4, 0, 360, 1, -1); m = G(m, 1.6)
        A = np.float32([[1 / k, 0, x - tx / k], [0, 1 / k, y - ty / k]]); A2 = A.copy(); big_ = cv2.warpAffine(img, np.float32([[A[0,0], 0, A[0,2] - A[0,0] * PX], [0, A[1,1], A[1,2] - A[1,1] * PY]]), (CW, CH), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP); ma = cv2.warpAffine(m, np.float32([[A[0,0], 0, A[0,2] - A[0,0] * PX], [0, A[1,1], A[1,2] - A[1,1] * PY]]), (CW, CH), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP)[..., None] * (EX >= W)[..., None]
        out = out * (1 - ma) + big_ * .97 * ma
    return np.clip(out, 0, 255)

# ================================================================== across the street
def street(fl, src_, hin, foot_hull):
    """fl: the painting with the diner taken out (only a rough guess where it stood); hin: where that was"""
    out = on_canvas(fl); known = INSIDE.copy(); known[PY:PY+H, PX:PX+W] = hin == 0; X, Y = EX, EY; P = src_; known[PY:PY+16, PX+1291:PX+1700] = False      # frayed canvas along the top of the night
    rng = np.random.default_rng(21)
    # --- brick
    brick_ok = np.zeros((H, W), bool)
    for x0, y0, x1, y1 in ((88,4,206,322), (330,4,346,322), (553,4,662,322), (352,4,444,322), (778,6,846,212)): brick_ok[y0:y1, x0:x1] = True
    lit = np.zeros((H, W), bool); yy, xx = np.mgrid[0:H, 0:W]; edge_ = 88 + .172 * (xx - 350); lit = (xx > 350) & (yy > edge_)
    near = np.abs(yy - edge_) < 14; b_ok = brick_ok & ~(near & (xx > 340)); lo, _ = nblur(P, b_ok & ~lit, 13); lo2, _ = nblur(P, b_ok & lit, 13); BD = np.where(lit[..., None], P - lo2, P - lo) * b_ok[..., None]
    R = np.s_[PY-150:PY+345, PX-340:PX+1292]; Xr, Yr = X[R], Y[R]; q = quilt(np.zeros(Xr.shape + (3,), np.float32), np.zeros(Xr.shape, bool), np.ones(Xr.shape, bool), BD[:330, :860], b_ok[:330, :860], 44, 14, None, seed=22)
    dark_l = P[20:320, 90:205].mean(1); dark_l = G(dark_l[:, None], .01, 30)[:, 0]                       # by height, on the shaded front
    top = P[2:14].copy(); top[:, 852:] = top[:, 790:850].mean((0, 1)); tl = G(top.mean(0)[None], 50, .01)[0]                                   # by position, along the top of the canvas
    Lt = tl[np.clip(Xr, 0, W - 1).astype(int)]
    left = dark_l[np.clip(Yr - 20, 0, 299).astype(int)]
    shade_r = P[30:120, 780:845].mean((0, 1)); lit_r = P[186:216, 778:845].mean((0, 1)) * .6 + P[322:334, 700:770].mean((0, 1)) * .4
    a = ss(-1.5, 1.5, Yr - (88 + .172 * (Xr - 350)) + wobble(Xr.shape[1], 6, .8, 3))[..., None]; right = shade_r * (1 - a) + lit_r * a
    w = ss(770, 782, Xr)[..., None]; L = np.where((Xr < 40)[..., None], left, right * w + Lt * (1 - w)); t = ss(30, -10, Yr)[..., None]; L = L * (1 - t) + Lt * t
    L = L * (1 + .05 * ss(0, -140, Yr))[..., None] * np.array([.97, .98, 1.02], np.float32); B = np.clip(L + q, 0, 255)
    # --- windows: a blind of any length, black below it, lintel and sill
    def pane(w, h, box, seed):
        x0, y0, x1, y1 = box; s = P[y0:y1, x0:x1]; m = s.mean((0, 1)); n = 26; d = s - G(s, 10)
        return m + quilt(np.zeros((max(h, n + 8), max(w, n + 8), 3), np.float32), np.zeros((max(h, n + 8), max(w, n + 8)), bool), np.ones((max(h, n + 8), max(w, n + 8)), bool), d, np.ones(d.shape[:2], bool), n, 8, None, seed)[:h, :w]
    BLIND = [(222,48,316,112), (456,56,540,122), (676,62,760,160)]; BLACK = [(222,130,312,212), (676,204,752,272), (460,192,506,268)]
    def window(xc, ytop, w, h, blind, kind, seed, warm=False):
        nonlocal B
        ox, oy = -340, -150; sl = .02
        def put(im, x0, y0, soft=.8, wob=1.0):
            nonlocal B
            hh, ww = im.shape[:2]; X0, Y0 = int(round(x0 - ox)), int(round(y0 - oy)); pad = 4; m = np.zeros((hh + 8, ww + 8), np.float32); gx, gy = np.meshgrid(np.arange(ww + 8) - 4., np.arange(hh + 8) - 4.)
            m = np.clip(gx - wobble(hh + 8, 9, wob, seed + 1)[:, None] + .5, 0, 1) * np.clip(ww - gx + wobble(hh + 8, 9, wob, seed + 2)[:, None] - .5, 0, 1) * np.clip(gy - sl * gx + wobble(ww + 8, 12, wob * .6, seed + 3)[None] + .5, 0, 1) * np.clip(hh + sl * gx - gy + wobble(ww + 8, 12, wob * .6, seed + 4)[None] - .5, 0, 1)
            m = G(m, soft)[..., None]; im = cv2.copyMakeBorder(im.astype(np.float32), 4, 4, 4, 4, cv2.BORDER_REPLICATE); Y1, X1 = Y0 - 4, X0 - 4; a0, b0 = max(0, -Y1), max(0, -X1); h2, w2 = min(hh + 8, B.shape[0] - Y1), min(ww + 8, B.shape[1] - X1)
            if h2 <= a0 or w2 <= b0: return
            s = B[Y1+a0:Y1+h2, X1+b0:X1+w2]; s[:] = s * (1 - m[a0:h2, b0:w2]) + im[a0:h2, b0:w2] * m[a0:h2, b0:w2]
        x0 = xc - w / 2; sill = P[268:287, 217:317] if not warm else P[284:301, 672:766]; lint = P[28:41, 222:312] if not warm else P[38:52, 674:762]
        put(np.tile(B[0:1, 0:1] * 0 + np.array([44, 20, 14], np.float32), (9, w + 12, 1)) * 1., x0 - 2, ytop + h + 17, 2.2)                      # sill's shadow
        put(cv2.resize(lint, (w + 10, 13), interpolation=cv2.INTER_AREA), x0 - 5, ytop - 13, 1.1, 1.4)
        put(pane(w, h, BLACK[kind], seed), x0, ytop)
        if blind > 6: put(pane(w, blind, BLIND[kind], seed + 9), x0, ytop, .8, .8)
        put(cv2.resize(sill, (w + 14, 18), interpolation=cv2.INTER_AREA), x0 - 7, ytop + h, .9, 1.1)
    window(-195, 34, 98, 228, 128, 1, 31)                                                                   # the next window along
    for i, (xc, sy, bl, kd) in enumerate(((-196, -74, 40, 0), (30, -73, 224, 2), (268, -68, 96, 1), (498, -61, 170, 0), (716, -54, 60, 2), (930, -47, 224, 1), (1142, -40, 110, 0))): window(xc, sy - 226, 96, 226, bl, kd, 40 + i * 7, xc > 350)
    window(930, 61, 92, 224, 78, 2, 95, True)
    # the window the canvas cuts in half
    n = 272; y0 = 20; hb = B[150+y0:150+y0+n, 340-30:340]; edge = G(P[y0:y0+n, 1:9].mean(1)[:, None], .01, .8); tx = P[y0:y0+n, 8:38]; part = edge + (tx - G(tx, 9, .01)) * .8
    ins = np.arange(n) + y0; lo_ = np.where((ins < 36) | (ins > 262), -28, -20).astype(np.float32); lo_ = G(lo_[:, None], .01, .7)[:, 0]; gx = np.arange(-30, 0)[None]
    m = G(np.clip(gx - lo_[:, None] - wobble(n, 10, .9, 77)[:, None], 0, 1), .8)[..., None]; hb[:] = hb * (1 - m) + part * m
    keep = known[R] | (Yr >= 334 + .012 * np.maximum(Xr, 0)); o = out[R]; o[~keep] = B[~keep]
    # --- night, beyond the end of the building
    xe = 1288 + wobble(CH, 14, 1.2, 8)[:, None]; nd = P[470:640, 1560:1740]; nd = nd - G(nd, 18)
    sk = np.s_[0:PY+345, PX+1280:CW]; n = quilt(np.zeros((PY + 345, CW - PX - 1280, 3), np.float32), np.zeros((PY + 345, CW - PX - 1280), bool), np.ones((PY + 345, CW - PX - 1280), bool), nd, np.ones(nd.shape[:2], bool), 60, 18, None, 24)
    base = P[2:30, 1300:1420].mean((0, 1)); a = (ss(-1, 1, X - xe)[sk] * ~known[sk])[..., None]; out[sk] = out[sk] * (1 - a) + (base * (1 - .16 * ss(100, -400, Y[sk]))[..., None] + n * .6) * a
    # --- shop front, left of the canvas
    F = np.s_[PY+326:PY+944, PX-340:PX]; Xf, Yf = X[F], Y[F]; S = np.zeros(Xf.shape + (3,), np.float32)
    def rowfill(x0, x1, y0, y1, sx0, sx1, seed, tol=2, bad=None, ref=None):
        """rows y0..y1 of a source strip, re-quilted in place into columns x0..x1"""
        s = P[y0:y1, sx0:sx1]; ok = np.ones(s.shape[:2], bool) if bad is None else ~bad[y0:y1, sx0:sx1]; b, _ = nblur(s, ok, 14, .01); d = (s - b) * ok[..., None]; med = np.stack([np.median(s[i][ok[i]], 0) if ok[i].any() else np.zeros(3) for i in range(y1 - y0)]).astype(np.float32) if ref is None else ref
        n = min(28, (y1 - y0) - 9, (sx1 - sx0) - 9); return G(med[:, None], .01, .5) + quilt(np.zeros((y1 - y0, x1 - x0, 3), np.float32), np.zeros((y1 - y0, x1 - x0), bool), np.ones((y1 - y0, x1 - x0), bool), d, ok, n, 8, tol, seed)
    bad = np.zeros((H, W), bool); bad[522:585, 272:356] = True
    def lay(im, x0, y0): S[y0-326:y0-326+im.shape[0], x0+340:x0+340+im.shape[1]] = im
    lay(rowfill(-340, 0, 326, 404, 4, 330, 51), -340, 326)
    lay(rowfill(-340, 0, 400, 944, 3, 70, 52, 6), -340, 400)                                              # the dark pier runs on a little
    lay(rowfill(-340, -92, 404, 476, 112, 335, 53), -340, 404)                                            # then another shop, with nothing in its window
    dk = P[600:740, 256:372]; k_ = dk - G(dk, 12); g_ = quilt(np.zeros((368, 248, 3), np.float32), np.zeros((368, 248), bool), np.ones((368, 248), bool), k_, np.ones(k_.shape[:2], bool), 40, 12, None, 54); glass = dk.mean((0, 1)) + g_
    lay(glass, -340, 476)
    lay(rowfill(-340, -92, 842, 944, 112, 335, 55), -340, 842)
    pil = P[404:930, 384:412] * np.array([.70, .74, .84], np.float32); pil = cv2.resize(pil, (30, 526)); lay(pil, -94, 408); 
    S = np.clip(S, 0, 255); base_y = 934 - .016 * (Xf - 0)
    a = (ss(-1, 1, Yf - (332 + wobble(340, 20, .6, 60)[None])) * ss(1, -1, Yf - base_y))[..., None]; o = out[F]; o[:] = o * (1 - a) + S * a
    # --- shop front, where the diner stood: lit wall behind the glass, counter, then the end of the window
    F = np.s_[PY+335:PY+935, PX+780:PX+1000]; Xf, Yf = X[F], Y[F]; e = np.median(P[335:935, 786:803], 1); S = np.repeat(e[:, None], 220, 1).astype(np.float32)
    yy_ = np.arange(335, 935); teal = P[520:600, 745:790].mean((0, 1)); pale = P[690:742, 786:804].mean((0, 1)); i = (yy_ >= 486) & (yy_ < 750); a = ss(-2.5, 2.5, Yf - (750 - 2.72 * (Xf - 760)))[..., None]; S[i] = (teal * (1 - a) + pale * a)[i]
    hy, hx = np.mgrid[0:600, 0:220].astype(np.float32); fall = np.where(hy < 72, .032, np.where(hy > 480, -.012, .004)) * np.maximum(hx - 20, 0); S = cv2.remap(S, hx, (hy - fall).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE); xp = 848; pl = cv2.resize(P[408:915, 569:592], (24, 507)); S[408-335:915-335, xp-780:xp+24-780] = pl; i = (Xf > xp + 23) & (Yf > 408) & (Yf < 900); S[i] = P[600:800, 430:510].mean((0, 1))
    tx = P[600:752, 420:512]; tx = tx - G(tx, 12); S += quilt(np.zeros(S.shape, np.float32), np.zeros(S.shape[:2], bool), np.ones(S.shape[:2], bool), tx, np.ones(tx.shape[:2], bool), 40, 12, None, 61)
    m = ~known[F] & (Yf < 914) ; o = out[F]; o[m] = np.clip(S, 0, 255)[m]
    # --- the far kerb and the road, running on to the left
    C = Bands([[(0,934),(200,931),(350,928)], [(0,950),(200,939),(350,929.5)], [(0,966),(200,957),(350,949)], [(0,979),(200,972),(350,966)], [(0,1008),(200,988),(350,978)], [(0,1130),(100,1112),(200,1101),(350,1084)], [(0,1175),(100,1157),(200,1146),(350,1129)]], -700, 350, 0)
    Rr = C.flat(out, PX, PY); K = C.flat(known.astype(np.float32), PX, PY) > .99; rows = np.arange(C.h)[:, None]; u = np.arange(C.x0, C.x1)[None]
    L = G(run_on(Rr, K, -1, 60, 300, 500), 6, .6); D = rowdetail(Rr, K, 40); Q = quilt(np.where(K[..., None], D, 0), K, ~K, D, K, 44, 14, 3, seed=63); p = np.where(K[..., None], Rr, L + Q)
    o = out.copy(); C.lay(np.clip(p, 0, 255), o); yk = np.interp(X, np.arange(C.x0, C.x1), C.Y[5]); y0 = np.interp(X, np.arange(C.x0, C.x1), C.Y[0]); m = (X < 0) & (Y >= y0 - .5) & (Y < yk + 6); out[m] = o[m]
    # --- pavement: the pools and bars of window light keep going the way they were going
    foot = Bands.run(FOOT, X); pk = known & (Y > np.where(X < 800, Bands.run([(0,1130),(100,1112),(200,1101),(350,1084),(500,1072),(800,1052)], X) + 4, 9e9 * (X >= 800) + 0) ) if False else known & (((X < 800) & (Y > Bands.run([(0,1130),(100,1112),(200,1101),(350,1084),(500,1072),(800,1052)], X) + 5) & ~((X > 740) & (Y < 1190))) | ((X >= 800) & (Y > foot + 9)))
    s1, w1 = nblur(out, pk, 7, 4); s2, _ = nblur(out, pk, 60, 30); slope = .25; d1 = np.maximum(-X, 0); yl = Y - slope * d1; viaL = (X < 0) & (yl <= H - 6)
    sx = np.where(viaL, 2., X + np.maximum(Y - (H - 6), 0) / slope); sy = np.where(viaL, np.maximum(yl, 1130 + 6 + 0 * yl), H - 6.); dist = np.where(viaL, d1, np.maximum(sx - X, 0)); lim = 1880.; over_ = np.maximum(sx - lim, 0); sx = np.minimum(sx, lim)
    mx, my = (sx + PX).astype(np.float32), (sy + PY).astype(np.float32); A1 = cv2.remap(s1, mx, my, cv2.INTER_LINEAR); A2 = cv2.remap(s2, mx, my, cv2.INTER_LINEAR); mean = out[pk & (Y > 1250)].mean(0)
    t = (1 - np.exp(-dist / 520.))[..., None]; L = A1 * (1 - t) + A2 * t; g = np.random.default_rng(66).normal(0, 1, (CH // 4 + 1, CW // 4 + 1)).astype(np.float32); g = G(g, 60, 10); M_ = cv2.getRotationMatrix2D((CW / 8, CH / 8), 14, 1.25); g = cv2.warpAffine(g, M_, (g.shape[1], g.shape[0]), borderMode=cv2.BORDER_REFLECT); g = cv2.resize(g, (CW, CH), interpolation=cv2.INTER_CUBIC); g /= g.std()
    bars = (np.tanh(g * 1.4) * ss(0, 260, np.minimum(dist, np.maximum(Y - H, 0) * 3 + d1)))[..., None]; L = L + bars * np.array([8, 9.5, 7], np.float32); r = ss(0, 900, over_)[..., None]; L = L * (1 - r * .5) + (mean + bars * 6) * r * .5
    L *= (1 - .34 * ss(H, 1800, Y) - .05 * ss(0, 700, d1))[..., None]
    pd, _ = nblur(P, pk[PY:PY+H, PX:PX+W], 26, 16); PD = (P - pd) * pk[PY:PY+H, PX:PX+W][..., None]; k = 1.2; PD = cv2.resize(PD[1080:], None, fx=k, fy=k); pok = cv2.resize(pk[PY+1080:PY+H, PX:PX+W].astype(np.uint8), (PD.shape[1], PD.shape[0]), interpolation=cv2.INTER_NEAREST) > 0
    U = np.s_[PY+1110:CH, 0:CW]; todo = ((~INSIDE) & ((X >= 0) | (Y > yk))) | (~known & (Y > foot - 70) & (X > 760)); base_ = out - s1 * 0; hp = np.where(pk[..., None], out - nblur(out, pk, 26, 16)[0], 0)
    Q = np.zeros_like(out); Q[U] = quilt(hp[U], pk[U], todo[U], PD, pok, 84, 26, None, seed=67, tries=220)
    m = todo & (Y > np.where(X < 0, yk - 3, 1120)); a = np.where(X < 0, ss(yk - 2, yk + 3, Y), 1.)[..., None] * m[..., None]; out = out * (1 - a) + np.clip(L + Q, 0, 255) * a
    # the diner's own shade: whatever tone met its foot carries on beneath it, into the dark
    ug = ~known & (X > 740) & (Y > np.where(X < 830, 1000, 1080)); ik = known & (Y > 1000) | (~INSIDE & (Y > foot)); dd, ix = ndi.distance_transform_edt(~ik, return_indices=True); near_ = G(out[ix[0], ix[1]], 5)
    under = near_ * (1 - .66 * ss(2, 46, dd) * ss(1105, 1135, Y))[..., None]; b = (ug & INSIDE) | (~INSIDE & (X > W - 700) & (Y > 1100) & (Y < foot)); out = np.where(b[..., None], under, out); c = (.30 * np.exp(-np.maximum(Y - foot, 0) / 7.) * (~INSIDE & (X > 1500) & (Y >= foot)))[..., None]; out = out * (1 - c)
    # nothing is ever left bare
    bare = out.max(2) < 1; idx = ndi.distance_transform_edt(bare, return_distances=False, return_indices=True); out = np.where(bare[..., None], out[idx[0], idx[1]], out)
    return np.clip(out, 0, 255)
