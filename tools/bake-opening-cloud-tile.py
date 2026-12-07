"""Wrap a cloud-only area of the opening sky for use beyond its original lens."""
from pathlib import Path
import numpy as np
from PIL import Image
assets=Path(__file__).resolve().parents[1]/'assets'
im=np.asarray(Image.open(assets/'heaven-gate-cloudscape.webp').convert('RGB'),dtype=np.float32)
# Overscan both axes. Blend only the overlap, leaving the middle unchanged.
def wrap(im, axis, size, margin):
    im=np.moveaxis(im,axis,0)
    out=im[:size].copy()
    t=(np.arange(margin,dtype=np.float32)/margin)[:,None,None]
    t=t*t*(3-2*t)
    out[:margin]=im[size:size+margin]*(1-t)+im[:margin]*t
    return np.moveaxis(out,0,axis)
tile=wrap(wrap(im[502:940,90:954],1,768,96),0,384,54)
Image.fromarray(np.uint8(np.clip(tile,0,255))).save(assets/'opening-cloud-bank.webp',quality=95,method=6)
