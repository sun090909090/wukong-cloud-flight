"""Build lightweight web assets from the original rig without changing mesh or animation data."""
import gzip, io, json, struct
from pathlib import Path
from PIL import Image

assets = Path(__file__).resolve().parents[1] / 'assets'
def texture(source, quality):
    with Image.open(source) as image:
        image.thumbnail((2048,2048), Image.Resampling.LANCZOS)
        out = io.BytesIO()
        image.save(out, 'WEBP', quality=quality, method=5)
        return out.getvalue()

def chunk(tag, data):
    return struct.pack('<I4s',len(data),tag) + data

raw = (assets/'孙悟空.glb').read_bytes()
size, = struct.unpack_from('<I', raw, 12)
doc = json.loads(raw[20:20+size])
data = raw[28+size:]
assert len(doc['buffers']) == 1
images = {i['bufferView']:i['name'] for i in doc['images']}
packed = bytearray()
for index, view in enumerate(doc['bufferViews']):
    start = view.get('byteOffset',0)
    part = data[start:start+view['byteLength']]
    if index in images:
        part = texture(io.BytesIO(part), 92 if 'normal' in images[index] else 90)
    view.update(byteOffset=len(packed),byteLength=len(part))
    packed.extend(part)
    packed.extend(bytes(-len(packed)%4))
doc['buffers'][0]['byteLength'] = len(packed)
meta = json.dumps(doc,separators=(',',':')).encode()
body = chunk(b'JSON',meta+b' '*(-len(meta)%4)) + chunk(b'BIN\0',packed)
model = struct.pack('<4sII',b'glTF',2,len(body)+12) + body
(assets/'wukong-web.glb.gz').write_bytes(gzip.compress(model,compresslevel=7,mtime=0))
(assets/'staff-web.webp').write_bytes(texture(assets/'staff-color.webp',90))
