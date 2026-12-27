"""Shared by build_layers.py and build_figures.py: the source, masks and inpainting.

needs: numpy pillow scipy opencv-python-headless onnxruntime
model: https://huggingface.co/Carve/LaMa-ONNX
All coordinates are painting pixels (2576x1406).
"""
import sys, json, os, hashlib, tempfile
import numpy as np, cv2
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
import onnxruntime as ort

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'layers')
src = np.array(Image.open(os.path.join(ROOT, 'assets-src', 'nighthawks.png')).convert('RGB')).astype(np.float32)
H, W = src.shape[:2]
src[:, :4] = src[:, 4:5]; src[:, -4:] = src[:, -5:-4]; src[:4] = src[4:5]; src[-4:] = src[-5:-4]      # frayed canvas edge
PX, PR, PY = 1060, 450, 400            # how far the canvas extends past the frame: left, right, top and bottom (4096 wide is all some phones can hold)
CW, CH = W + PX + PR, H + 2 * PY
CACHE = os.path.join(tempfile.gettempdir(), 'nighthawk-lama'); os.makedirs(CACHE, exist_ok=True)   # reruns skip unchanged fills
opts = ort.SessionOptions(); opts.intra_op_num_threads = max(2, (os.cpu_count() or 4) // 2)
_sess = None
def session():
    global _sess
    if _sess is None: _sess = ort.InferenceSession(sys.argv[1], opts, providers=['CPUExecutionProvider'])
    return _sess

def poly(pts, size=(W, H), off=(0, 0), blur=0.6, ss=4):
    """anti-aliased polygon mask, 0..1"""
    pts = np.array(pts, float) + off
    x0, y0 = np.maximum(np.floor(pts.min(0)).astype(int) - 6, 0)
    x1, y1 = np.minimum(np.ceil(pts.max(0)).astype(int) + 6, size)
    im = Image.new('L', ((x1 - x0) * ss, (y1 - y0) * ss))
    ImageDraw.Draw(im).polygon([((x - x0) * ss, (y - y0) * ss) for x, y in pts], fill=255)
    a = np.array(im.resize((x1 - x0, y1 - y0), Image.BOX), np.float32) / 255
    m = np.zeros((size[1], size[0]), np.float32); m[y0:y1, x0:x1] = cv2.GaussianBlur(a, (0, 0), blur)
    return m

def smooth(pts, n=5):
    """closed Catmull-Rom through the points, for organic silhouettes"""
    p = np.array(pts, float); r = []
    for i in range(len(p)):
        a, b, c, d = p[i - 1], p[i], p[(i + 1) % len(p)], p[(i + 2) % len(p)]
        for t in np.arange(n) / n:
            q = .5 * (2*b + (c-a)*t + (2*a-5*b+4*c-d)*t*t + (3*b-a-3*c+d)*t**3)
            r.append(.35 * (b + (c - b) * t) + .65 * q)
    return r

def grow(m, r): return cv2.dilate((m > .02).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2*r+1, 2*r+1)))
def shrink(m, r): return cv2.erode((m > .98).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2*r+1, 2*r+1)))

def lama(img, mask, box, feather=1.0):
    """inpaint mask inside box=(x0,y0,x1,y1)"""
    x0, y0, x1, y1 = box; c = img[y0:y1, x0:x1]; m = mask[y0:y1, x0:x1].astype(np.float32)
    small = cv2.resize(c, (512, 512), interpolation=cv2.INTER_AREA) / 255
    sm = (cv2.resize(m, (512, 512), interpolation=cv2.INTER_LINEAR) > .01).astype(np.float32)
    key = os.path.join(CACHE, hashlib.sha1(small.astype(np.float32).tobytes() + sm.tobytes()).hexdigest() + '.npy')
    if os.path.exists(key): out = np.load(key)
    else:
        sess = session(); out = sess.run(None, {sess.get_inputs()[0].name: small.transpose(2, 0, 1)[None].astype(np.float32),
                              sess.get_inputs()[1].name: sm[None, None]})[0][0].transpose(1, 2, 0)
        np.save(key, out)
    if out.max() <= 2: out = out * 255
    out = cv2.resize(out.astype(np.float32), (x1 - x0, y1 - y0), interpolation=cv2.INTER_CUBIC)
    a = np.maximum(m, cv2.GaussianBlur(m, (0, 0), feather))[..., None] if feather else m[..., None]
    r = img.copy(); r[y0:y1, x0:x1] = np.clip(c * (1 - a) + out * a, 0, 255); return r

def grain(img, mask, amt=3.0, seed=1):
    """give filled areas the canvas tooth of the painting"""
    n = np.random.default_rng(seed).normal(0, 1, img.shape[:2]).astype(np.float32)
    n = (cv2.GaussianBlur(n, (0, 0), .7) * 2 + cv2.GaussianBlur(n, (0, 0), sigmaX=7, sigmaY=1) * 4) * amt * .5
    return np.clip(img + (n * mask)[..., None], 0, 255)

def bleed(rgb, a):
    """push solid colour outwards under transparent pixels"""
    idx = ndi.distance_transform_edt(a < .9, return_distances=False, return_indices=True)
    f = rgb[idx[0], idx[1]]; return np.where((a < .9)[..., None], f, rgb)

# ------------------------------------------------------------------ silhouettes
player = [(1369,725),(1380,721),(1388,716),(1397,700),(1405,697),(1418,698),(1432,703),(1438,712),(1440,722),(1441,731),(1450,739),(1455,747),(1448,752),(1438,753),(1436,762),(1433,774),(1445,779),(1458,787),(1465,795),(1468,806),(1455,812),(1443,808),(1437,818),(1435,835),(1433,850),(1431,868),(1429,885),(1433,897),(1436,908),(1440,920),(1450,935),(1462,950),(1471,965),(1474,972),(1471,985),(1470,1012),(1432,1012),(1427,987),(1420,983),(1380,984),(1350,981),(1340,975),(1325,967),(1318,955),(1322,925),(1330,905),(1333,880),(1324,865),(1325,835),(1328,805),(1340,795),(1360,780),(1370,768),(1388,759),(1385,750),(1383,738),(1372,735)]
parm = [(1446,790),(1456,786),(1465,795),(1468,806),(1469,820),(1473,835),(1482,836),(1481,850),(1487,853),(1485,862),(1480,866),(1480,876),(1474,885),(1473,890),(1462,889),(1455,878),(1449,868),(1443,856),(1434,850),(1434,830),(1436,815),(1441,804)]
pmug = [(1478,877),(1486,875),(1495,877),(1496,882),(1495,900),(1488,903),(1475,901),(1473,893),(1475,882)]
man = [(1760,723),(1782,717),(1782,700),(1788,690),(1800,685),(1818,685),(1826,690),(1832,704),(1834,717),(1851,717),(1849,721),(1838,725),(1835,728),(1833,735),(1829,742),(1829,748),(1840,748),(1848,755),(1851,770),(1852,790),(1855,820),(1855,850),(1862,857),(1868,865),(1862,867),(1861,870),(1857,868),(1840,867),(1817,869),(1800,867),(1760,865),(1745,863),(1735,858),(1704,857),(1712,840),(1719,825),(1724,800),(1722,775),(1724,760),(1735,752),(1760,748),(1768,742),(1780,745),(1779,731),(1770,729)]
mmug = [(1766,846),(1776,844),(1787,846),(1789,849),(1787,868),(1779,871),(1768,868),(1766,862),(1760,855),(1761,848)]
woman = [(1918,700),(1925,692),(1940,689),(1955,694),(1963,702),(1967,716),(1973,735),(1976,749),(1983,755),(1988,765),(1989,778),(1984,790),(1982,800),(1977,820),(1972,840),(1966,857),(1962,861),(1935,863),(1910,865),(1896,864),(1870,863),(1862,858),(1861,850),(1868,845),(1880,843),(1890,847),(1892,838),(1884,810),(1881,798),(1875,790),(1875,772),(1880,762),(1888,758),(1890,750),(1900,740),(1908,720),(1912,708)]
whand = [(1899,863),(1896,850),(1903,832),(1912,815),(1922,800),(1930,787),(1938,783),(1942,775),(1943,762),(1950,763),(1956,767),(1956,775),(1955,783),(1957,790),(1952,800),(1940,803),(1933,810),(1927,825),(1920,840),(1911,863)]
jerk = [(2064,765),(2068,755),(2075,743),(2080,744),(2105,750),(2138,761),(2130,772),(2121,783),(2120,794),(2131,799),(2150,803),(2175,815),(2198,826),(2208,838),(2222,852),(2232,868),(2243,888),(2255,910),(2261,926),(2200,927),(2150,925),(2130,921),(2072,920),(2085,905),(2090,890),(2092,870),(2094,850),(2093,838),(2087,828),(2080,824),(2067,826),(2064,818),(2066,812),(2060,806),(2062,801),(2052,800),(2058,790),(2057,784),(2062,770)]
M = {k: poly(smooth(v)) for k, v in dict(player=player, parm=parm, pmug=pmug, man=man, mmug=mmug, woman=woman, whand=whand, jerk=jerk).items()}

