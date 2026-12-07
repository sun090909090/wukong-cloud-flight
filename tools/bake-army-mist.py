"""Match broad illumination at the edge of the photographed ranks to the sky.
Usage: python3 tools/bake-army-mist.py
The original alpha traces around buildings, banners and the central flight lane.
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

root = Path(__file__).resolve().parents[1] / "assets"
ranks = Image.open(root / "heaven-army-ranks.webp").convert("RGBA")
sky = Image.open(root / "heaven-gate-cloudscape.webp").resize((1672,941), Image.Resampling.LANCZOS).crop((0,292,1672,633))
rgb = ranks.convert("RGB")
def field(im, radius=0):
    if radius: im = im.filter(ImageFilter.GaussianBlur(radius))
    return np.asarray(im, dtype=np.float32)/255
def smooth(start, end, x):
    x=np.clip((x-start)/(end-start),0,1)
    return x*x*(3-2*x)
alpha = field(ranks.getchannel("A"))
u = np.linspace(0,1,ranks.width)[None,:]
v = np.linspace(0,1,ranks.height)[:,None]
# Let the flanks recede at staggered depths, following the clouds around them.
width=.078+.036*np.sin(v*12+.6)+.024*np.cos(v*22)
ends=smooth(.008,width,np.minimum(u,1-u))
edge=1-field(ranks.getchannel("A"),24)*ends
# Change only low spatial frequencies. Preserve individual flags, helmets
# and sunlit crenellations even where the surrounding mist is graded.
low = field(sky,24)-field(rgb,24)
detail = field(rgb,6)-field(rgb,24)
corrected = field(rgb) + np.clip(low,-.24,.24)*(.27+.66*edge[:,:,None])-detail*(.08+.24*edge[:,:,None])
a = alpha*ends*(.72+.28*(1-edge))
rgba = np.dstack((np.clip(corrected,0,1),np.clip(a,0,1)))
Image.fromarray(np.uint8(rgba*255+.5)).save(root/'army-mist.webp',quality=96,method=6)
