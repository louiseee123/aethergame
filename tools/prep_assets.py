"""Cut the three weapon reference images out of their backgrounds -> transparent icons, bleed-padded textures, masks."""
import numpy as np, cv2, json, os
from scipy import ndimage as ndi

SRC = '/home/user/uploads'
OUT = '/home/user/tools/out'
os.makedirs(OUT, exist_ok=True)

def load(name):
    im = cv2.imread(f'{SRC}/{name}', cv2.IMREAD_COLOR)
    return cv2.cvtColor(im, cv2.COLOR_BGR2RGB)

def bg_mask_cream(rgb):
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    border = np.concatenate([lab[:6].reshape(-1, 3), lab[-6:].reshape(-1, 3), lab[:, :6].reshape(-1, 3), lab[:, -6:].reshape(-1, 3)])
    ref = np.median(border, axis=0)
    d = np.linalg.norm(lab - ref, axis=2)
    return d < 13.0

def bg_mask_white(rgb):
    return (rgb.min(axis=2) >= 244)

def object_mask(rgb, bg):
    lab, n = ndi.label(bg)
    border_labels = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    sizes = ndi.sum(bg, lab, index=np.arange(1, n + 1))
    keep_bg = np.zeros_like(bg)
    for i in range(1, n + 1):
        if i in border_labels or sizes[i - 1] > 150:
            keep_bg |= (lab == i)
    obj = ~keep_bg
    lab2, n2 = ndi.label(obj)
    sizes2 = ndi.sum(obj, lab2, index=np.arange(1, n2 + 1))
    out = np.zeros_like(obj)
    for i in range(1, n2 + 1):
        if sizes2[i - 1] > 400:
            out |= (lab2 == i)
    out = cv2.morphologyEx(out.astype(np.uint8), cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    return out.astype(bool)

def crop_box(mask, pad):
    ys, xs = np.where(mask)
    return max(0, xs.min() - pad), max(0, ys.min() - pad), min(mask.shape[1], xs.max() + 1 + pad), min(mask.shape[0], ys.max() + 1 + pad)

def process(name, key, bgfn, erode=0):
    rgb = load(name)
    bg = bgfn(rgb)
    obj = object_mask(rgb, bg)
    if erode:
        obj = cv2.erode(obj.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)), iterations=erode).astype(bool)
    x0, y0, x1, y1 = crop_box(obj, 6)
    rgb_c, obj_c = rgb[y0:y1, x0:x1], obj[y0:y1, x0:x1]
    a = cv2.GaussianBlur(obj_c.astype(np.float32), (0, 0), 0.9)
    a = np.clip((a - 0.25) / 0.6, 0, 1)
    rgba = np.dstack([rgb_c, (a * 255).astype(np.uint8)])
    cv2.imwrite(f'{OUT}/{key}_rgba_full.png', cv2.cvtColor(rgba, cv2.COLOR_RGBA2BGRA))
    dist, (iy, ix) = ndi.distance_transform_edt(~obj_c, return_indices=True)
    tex = rgb_c[iy, ix]
    cv2.imwrite(f'{OUT}/{key}_tex_full.png', cv2.cvtColor(tex, cv2.COLOR_RGB2BGR))
    cv2.imwrite(f'{OUT}/{key}_mask.png', obj_c.astype(np.uint8) * 255)
    print(key, 'src', rgb.shape[:2][::-1], 'crop', (x0, y0, x1, y1), '->', obj_c.shape[::-1], 'obj px', int(obj_c.sum()))

process('image-1.png', 'revolver', bg_mask_cream, erode=3)
process('image-2.png', 'greatsword', bg_mask_white)
process('image-3.png', 'scythe', bg_mask_white)
