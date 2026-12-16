import io,sys,tempfile,pathlib,json
from PIL import Image
from unittest.mock import patch
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
import fetch_photos as f
im=Image.new('RGB',(1800,900),'red');buf=io.BytesIO();im.save(buf,'PNG');data=f.validated_photo(buf.getvalue());out=Image.open(io.BytesIO(data));assert out.format=='JPEG' and out.size==(1000,500)
try:f.validated_photo(b'<html>not an image</html>');raise AssertionError('Invalid image accepted')
except (OSError,ValueError):pass
assert f.raw_url('TeddyBear.jpg')=='https://upload.wikimedia.org/wikipedia/commons/0/00/TeddyBear.jpg'
assert len(json.loads((ROOT/'photo_sources.json').read_text()))==9
print('PASS importer image validation, resizing, known source URL and manifest (network unavailable; real downloads not tested)')
