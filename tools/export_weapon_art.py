"""
Weapon reference art -> game assets.
 - cut the object out of its backdrop (white / cream paper), strip the light halo
 - bleed-padded colour textures (.jpg) + emissive maps (.jpg)
 - transparent UI icons (.png)
 - smooth vector silhouettes (shapely) -> src/world/ronin/weaponArt.ts
"""
import numpy as np, cv2, json, os
from scipy import ndimage as ndi
from shapely.geometry import Polygon, MultiPolygon, box
from shapely.ops import unary_union

SRC = '/home/user/uploads'
ASSETS = '/home/user/src/assets/weapons'
TS_OUT = '/home/user/src/world/ronin/weaponArt.ts'
DBG = '/home/user/.shots'
os.makedirs(ASSETS, exist_ok=True)

def load(name):
    return cv2.cvtColor(cv2.imread(f'{SRC}/{name}', cv2.IMREAD_COLOR), cv2.COLOR_BGR2RGB)

def bg_cream(rgb):
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    b = np.concatenate([lab[:6].reshape(-1, 3), lab[-6:].reshape(-1, 3), lab[:, :6].reshape(-1, 3), lab[:, -6:].reshape(-1, 3)])
    return np.linalg.norm(lab - np.median(b, axis=0), axis=2) < 13.0

def bg_white(rgb):
    return rgb.min(axis=2) >= 244

def object_mask(bg, rgb=None, thin_white=True):
    lab, n = ndi.label(bg)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    sizes = ndi.sum(bg, lab, index=np.arange(1, n + 1))
    keep = np.zeros_like(bg)
    for i in range(1, n + 1):
        if i in border or sizes[i - 1] > 150:
            keep |= (lab == i)
    obj = ~keep
    lab2, n2 = ndi.label(obj)
    s2 = ndi.sum(obj, lab2, index=np.arange(1, n2 + 1))
    out = np.zeros_like(obj)
    for i in range(1, n2 + 1):
        if s2[i - 1] > 400:
            out |= (lab2 == i)
    out = cv2.morphologyEx(out.astype(np.uint8), cv2.MORPH_OPEN, np.ones((2, 2), np.uint8)).astype(bool)
    if rgb is not None:
        # strip the pale anti-aliased halo that hugs the outside of the artwork
        near = ndi.binary_dilation(~out, iterations=5)
        mx, mn = rgb.max(axis=2).astype(int), rgb.min(axis=2).astype(int)
        whitish = (mn >= 178) & ((mx - mn) < 42)
        out = out & ~(near & whitish)
        # hairline white gaps (e.g. the slit between the greatsword prongs) -> real slot
        white2 = (mn >= 200) & ((mx - mn) < 36)
        core = cv2.morphologyEx(white2.astype(np.uint8), cv2.MORPH_OPEN, np.ones((4, 4), np.uint8)).astype(bool)
        thin = white2 & ~core
        thin = ndi.binary_dilation(thin, iterations=2) & white2 | (thin & out)
        if thin_white:
            out = out & ~thin
        lab3, n3 = ndi.label(out)
        s3 = ndi.sum(out, lab3, index=np.arange(1, n3 + 1))
        out = np.isin(lab3, [i + 1 for i in range(n3) if s3[i] > 400])
    return out

def erode(m, it):
    if it <= 0: return m
    return cv2.erode(m.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)), iterations=it).astype(bool)

def bleed(rgb, mask):
    _, (iy, ix) = ndi.distance_transform_edt(~mask, return_indices=True)
    return rgb[iy, ix]

def save_jpg(path, rgb, q=92):
    cv2.imwrite(path, cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, q])

def save_icon(path, rgb, mask, longest):
    a = cv2.GaussianBlur(mask.astype(np.float32), (0, 0), 0.8)
    a = np.clip((a - 0.2) / 0.65, 0, 1)
    rgba = np.dstack([bleed(rgb, mask), (a * 255).astype(np.uint8)])
    ys, xs = np.where(mask)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    rgba = rgba[max(0, y0 - 3):y1 + 3, max(0, x0 - 3):x1 + 3]
    s = longest / max(rgba.shape[:2])
    rgba = cv2.resize(rgba, (max(1, int(rgba.shape[1] * s)), max(1, int(rgba.shape[0] * s))), interpolation=cv2.INTER_AREA)
    cv2.imwrite(path, cv2.cvtColor(rgba, cv2.COLOR_RGBA2BGRA))

def polys_from_mask(mask, eps=0.9, min_area=40.0, hole_min=30.0, smooth=1.1):
    """Smooth the stair-stepped pixel mask at 2x, trace, simplify with shapely (topology safe)."""
    big = cv2.resize(mask.astype(np.float32), None, fx=2, fy=2, interpolation=cv2.INTER_LINEAR)
    big = cv2.GaussianBlur(big, (0, 0), smooth * 2)
    big = (big > 0.5).astype(np.uint8)
    cnts, hier = cv2.findContours(big, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    if hier is None: return []
    hier = hier[0]
    out = []
    for i, c in enumerate(cnts):
        if hier[i][3] != -1: continue
        shell = (c[:, 0, :].astype(float) + 0.5) / 2.0
        if len(shell) < 4 or cv2.contourArea(c) / 4.0 < min_area: continue
        holes = []
        ch = hier[i][2]
        while ch != -1:
            hc = cnts[ch]
            if cv2.contourArea(hc) / 4.0 >= hole_min and len(hc) >= 4:
                holes.append((hc[:, 0, :].astype(float) + 0.5) / 2.0)
            ch = hier[ch][0]
        p = Polygon(shell, holes)
        if not p.is_valid: p = p.buffer(0)
        p = p.simplify(eps, preserve_topology=True)
        geoms = list(p.geoms) if isinstance(p, MultiPolygon) else [p]
        for g in geoms:
            if g.is_empty or g.area < min_area: continue
            out.append(g)
    return out

def poly_json(g):
    def ring(r):
        pts = list(r.coords)[:-1]
        return [[round(x, 1), round(y, 1)] for x, y in pts]
    return {'shell': ring(g.exterior), 'holes': [ring(h) for h in g.interiors]}

def draw_debug(path, rgb, groups, scale=1.0):
    img = cv2.cvtColor(rgb.copy(), cv2.COLOR_RGB2BGR)
    img = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
    cols = [(0, 255, 255), (0, 255, 0), (255, 128, 0), (255, 0, 255)]
    for gi, (name, polys) in enumerate(groups.items()):
        for g in polys:
            pts = np.array(g.exterior.coords) * scale
            cv2.polylines(img, [pts.astype(np.int32)], True, cols[gi % 4], 1, cv2.LINE_AA)
            for h in g.interiors:
                cv2.polylines(img, [(np.array(h.coords) * scale).astype(np.int32)], True, (0, 0, 255), 1, cv2.LINE_AA)
    cv2.imwrite(path, img)

art = {}

# ------------------------------------------------------------------ GREATSWORD (image-2)
rgb = load('image-2.png')
obj = erode(object_mask(bg_white(rgb), rgb), 1)
ys, xs = np.where(obj)
x0, y0, x1, y1 = max(0, xs.min() - 6), max(0, ys.min() - 6), xs.max() + 7, ys.max() + 7
rgb, obj = rgb[y0:y1, x0:x1], obj[y0:y1, x0:x1]
H, W = obj.shape
tex = bleed(rgb, obj)
save_jpg(f'{ASSETS}/greatsword_tex.jpg', tex)
hsv = cv2.cvtColor(tex, cv2.COLOR_RGB2HSV).astype(np.float32)
h, s, v = hsv[..., 0] * 2, hsv[..., 1] / 255, hsv[..., 2] / 255
red = ((h < 14) | (h > 340)) & (s > 0.55) & (v > 0.5)
em = np.clip((v - 0.45) / 0.3, 0, 1) * red
em = cv2.GaussianBlur(em.astype(np.float32), (0, 0), 0.8)
save_jpg(f'{ASSETS}/greatsword_em.jpg', (tex * em[..., None]).astype(np.uint8), 90)
save_icon(f'{ASSETS}/greatsword.png', rgb, obj, 340)
base = polys_from_mask(obj, eps=0.8)
band = lambda a, b: obj & (np.arange(H)[:, None] >= a) & (np.arange(H)[:, None] < b)
guard = polys_from_mask(erode(band(168, 345), 1), eps=0.8)
pommel = polys_from_mask(erode(band(14, 112), 1), eps=0.7)
grip = polys_from_mask(erode(band(100, 190), 1), eps=0.7)
art['greatsword'] = {
    'w': W, 'h': H,
    'base': [poly_json(g) for g in base], 'guard': [poly_json(g) for g in guard], 'pommel': [poly_json(g) for g in pommel],
}
draw_debug(f'{DBG}/gs_poly.png', tex, {'base': base, 'guard': guard, 'pommel': pommel}, 1.0)
print('greatsword', W, H, 'base pts', sum(len(g.exterior.coords) for g in base), 'holes', sum(len(g.interiors) for g in base))

# ------------------------------------------------------------------ SCYTHE (image-3)
rgb = load('image-3.png')
obj = erode(object_mask(bg_white(rgb), rgb, thin_white=False), 1)
ys, xs = np.where(obj)
x0, y0, x1, y1 = max(0, xs.min() - 4), max(0, ys.min() - 4), min(rgb.shape[1], xs.max() + 5), min(rgb.shape[0], ys.max() + 5)
rgb, obj = rgb[y0:y1, x0:x1], obj[y0:y1, x0:x1]
H, W = obj.shape
tex = bleed(rgb, obj)
S = 512.0 / W
tex_s = cv2.resize(tex, (512, int(round(H * S))), interpolation=cv2.INTER_AREA)
save_jpg(f'{ASSETS}/scythe_tex.jpg', tex_s, 90)
hsv = cv2.cvtColor(tex, cv2.COLOR_RGB2HSV).astype(np.float32)
h, s, v = hsv[..., 0] * 2, hsv[..., 1] / 255, hsv[..., 2] / 255
glow = (h > 255) & (h < 335) & (s > 0.18) & (v > 0.62)
em = np.clip((v - 0.58) / 0.25, 0, 1) * np.clip((s - 0.12) / 0.2, 0, 1) * glow
em = cv2.GaussianBlur(em.astype(np.float32), (0, 0), 1.0)
em_img = (tex * em[..., None]).astype(np.uint8)
save_jpg(f'{ASSETS}/scythe_em.jpg', cv2.resize(em_img, (512, int(round(H * S))), interpolation=cv2.INTER_AREA), 90)
save_icon(f'{ASSETS}/scythe.png', rgb, obj, 360)
base = polys_from_mask(obj, eps=0.85)
shaft = polys_from_mask(erode(obj & (np.arange(H)[:, None] >= 318), 1), eps=0.8)
from skimage.morphology import skeletonize
sk_mask = obj & (np.arange(H)[:, None] >= 340) & (np.arange(H)[:, None] <= H - 3)
sk = skeletonize(sk_mask)
sy, sx = np.where(sk)
def sk_at(yy):
    sel = np.abs(sy - yy) <= 2
    return float(sx[sel].mean()), float(yy)
G = sk_at(548)
up = sk_at(470); dn = sk_at(626)
tan = np.array([up[0] - dn[0], up[1] - dn[1]]); tan /= np.linalg.norm(tan)
phi = float(np.degrees(np.arctan2(-tan[0], -tan[1])))
xs_o = np.where(obj.any(axis=0))[0]
tip_x = int(xs_o.max()); tip_y = int(np.where(obj[:, tip_x])[0].mean())
lx = int(xs_o.min()); ly = int(np.where(obj[:, lx])[0].mean())
butt_y = int(np.where(obj.any(axis=1))[0].max()); butt_x = int(np.where(obj[butt_y])[0].mean())
print('scythe grip', G, 'phi', round(phi, 2), 'tip', (tip_x, tip_y), 'left spike', (lx, ly), 'butt', (butt_x, butt_y))
art['scythe'] = {'w': W, 'h': H, 'grip': [round(G[0], 1), round(G[1], 1)], 'phi': round(phi, 2), 'tip': [tip_x, tip_y], 'lspike': [lx, ly], 'butt': [butt_x, butt_y],
                 'base': [poly_json(g) for g in base], 'shaft': [poly_json(g) for g in shaft]}
draw_debug(f'{DBG}/sc_poly.png', tex, {'base': base, 'shaft': shaft}, 1.0)
# skeleton of the shaft for reference
print('scythe', W, H, 'base pts', sum(len(g.exterior.coords) for g in base), 'holes', sum(len(g.interiors) for g in base), 'shaft polys', len(shaft))

# ------------------------------------------------------------------ REVOLVER (image-1)
rgb = load('image-1.png')
obj = erode(object_mask(bg_cream(rgb)), 3)
ys, xs = np.where(obj)
rgb, obj = rgb[ys.min() - 4:ys.max() + 5, xs.min() - 4:xs.max() + 5], obj[ys.min() - 4:ys.max() + 5, xs.min() - 4:xs.max() + 5]
tex = bleed(rgb, obj)
h0, w0 = obj.shape
ANG = 22.0
M = cv2.getRotationMatrix2D((w0 / 2, h0 / 2), ANG, 1.0)
cs, sn = abs(M[0, 0]), abs(M[0, 1])
nw, nh = int(h0 * sn + w0 * cs), int(h0 * cs + w0 * sn)
M[0, 2] += nw / 2 - w0 / 2
M[1, 2] += nh / 2 - h0 / 2
rot_tex = cv2.warpAffine(tex, M, (nw, nh), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
rot_obj = cv2.warpAffine(obj.astype(np.float32), M, (nw, nh), flags=cv2.INTER_LINEAR) > 0.5
ys, xs = np.where(rot_obj)
y0, y1, x0, x1 = ys.min() - 3, ys.max() + 4, xs.min() - 3, xs.max() + 4
rot_tex, rot_obj = rot_tex[y0:y1, x0:x1], rot_obj[y0:y1, x0:x1]
rot_tex = bleed(rot_tex, rot_obj)
H, W = rot_obj.shape
save_jpg(f'{ASSETS}/revolver_tex.jpg', rot_tex, 92)
save_icon(f'{ASSETS}/revolver.png', rgb, obj, 320)
hsv = cv2.cvtColor(rot_tex, cv2.COLOR_RGB2HSV).astype(np.float32)
hh, ss, vv = hsv[..., 0] * 2, hsv[..., 1] / 255, hsv[..., 2] / 255
wood = ((hh > 8) & (hh < 38) & (ss > 0.42) & (vv > 0.25)) & rot_obj
wood = cv2.morphologyEx(wood.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
wood = cv2.morphologyEx(wood, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)).astype(bool)
lab, n = ndi.label(wood)
if n > 1:
    sizes = ndi.sum(wood, lab, index=np.arange(1, n + 1))
    wood = lab == (1 + int(np.argmax(sizes)))
xx = np.arange(W)[None, :]
steel = rot_obj & ~erode(wood, 0)
frame_mask = steel & (xx >= 262)
wood_mask = wood
frame = polys_from_mask(frame_mask, eps=0.8)
wood_p = polys_from_mask(wood_mask, eps=0.8)
silhouette = polys_from_mask(rot_obj, eps=0.8)
art['revolver'] = {'w': W, 'h': H, 'frame': [poly_json(g) for g in frame], 'wood': [poly_json(g) for g in wood_p]}
draw_debug(f'{DBG}/rv_poly.png', rot_tex, {'frame': frame, 'wood': wood_p}, 1.0)
# column profiles to measure the primitives (barrel / drum)
def col_extent(x):
    ys_ = np.where(rot_obj[:, x])[0]
    return (int(ys_.min()), int(ys_.max())) if len(ys_) else None
print('revolver', W, H, {x: col_extent(x) for x in (12, 30, 60, 120, 200, 250, 280, 300, 340, 400, 460, 500, 540)})
cv2.imwrite(f'{DBG}/rv_wood.png', wood.astype(np.uint8) * 255)

# ------------------------------------------------------------------ write TS data
lines = ['// GENERATED by tools/export_weapon_art.py from the reference weapon art. Do not edit by hand.',
         '// Coordinates are image pixels (origin top-left, y down) of the matching texture in src/assets/weapons.',
         'export interface ArtPoly { shell: number[][]; holes: number[][][]; }',
         'export interface GreatswordArt { w: number; h: number; base: ArtPoly[]; guard: ArtPoly[]; pommel: ArtPoly[]; }',
         'export interface ScytheArt { w: number; h: number; grip: number[]; phi: number; tip: number[]; lspike: number[]; butt: number[]; base: ArtPoly[]; shaft: ArtPoly[]; }',
         'export interface RevolverArt { w: number; h: number; frame: ArtPoly[]; wood: ArtPoly[]; }',
         'const DATA = ' + json.dumps(art, separators=(',', ':')) + ';',
         'export const WEAPON_ART = DATA as unknown as { greatsword: GreatswordArt; scythe: ScytheArt; revolver: RevolverArt };', '']
open(TS_OUT, 'w').write('\n'.join(lines))
print('wrote', TS_OUT, os.path.getsize(TS_OUT) // 1024, 'KB')
for f in sorted(os.listdir(ASSETS)): print(' ', f, os.path.getsize(f'{ASSETS}/{f}') // 1024, 'KB')
