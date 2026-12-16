import sys,struct,hashlib,zipfile,zlib
from pathlib import Path
from cryptography import x509
from cryptography.hazmat.primitives import hashes,serialization
from cryptography.hazmat.primitives.asymmetric import padding
p=Path(sys.argv[1]);raw=p.read_bytes()
def num(b,o):return struct.unpack_from('<I',b,o)[0]
def take(b):
 n=num(b,0);assert n<=len(b)-4
 return b[4:4+n],b[4+n:]
def one(b):
 v,b=take(b);assert not b;return v
end=num(raw,-6);assert raw[end-16:end]==b'APK Sig Block 42'
start=end-8-struct.unpack_from('<Q',raw,end-24)[0]
assert raw[start:start+8]==raw[end-24:end-16] and num(raw,start+16)==0x7109871a
signer=one(one(raw[start+20:end-24]))
data,remaining=take(signer);sigs,key=take(remaining)
digs,rest=take(data);certs,attrs=take(rest);assert one(attrs)==b''
pub=x509.load_der_x509_certificate(one(certs)).public_key()
assert one(key)==pub.public_bytes(serialization.Encoding.DER,serialization.PublicFormat.SubjectPublicKeyInfo)
assert num(one(sigs),0)==num(one(digs),0)==0x103
pub.verify(one(one(sigs)[4:]),data,padding.PKCS1v15(),hashes.SHA256())
sections=[raw[:start],raw[end:-22],raw[-22:-6]+struct.pack('<I',start)+raw[-2:]]
hashes2=b''.join(hashlib.sha256(b'\xa5'+struct.pack('<I',len(x))+x).digest() for x in sections)
assert one(one(digs)[4:])==hashlib.sha256(b'\x5a\x03\0\0\0'+hashes2).digest()
with zipfile.ZipFile(p) as z:
 assert not z.testzip()
 for entry in z.infolist():
  assert (entry.header_offset+30+len(entry.filename)+len(entry.extra))%4==0
 dex=z.read('classes.dex');assert dex[12:32]==hashlib.sha1(dex[32:]).digest() and num(dex,8)==zlib.adler32(dex[12:])
 assert num(dex,32)==len(dex) and b'https://qwiq-iota.vercel.app/' in dex
 xml=z.read('AndroidManifest.xml');assert num(xml,4)==len(xml)
 assert 'app.qwiq.storefront.MainActivity'.encode('utf-16le') in xml and 'uses-permission'.encode('utf-16le') not in xml
 offset=8
 while offset<len(xml):offset+=num(xml,offset+4)
 assert offset==len(xml)
print('PASS APK v2 RSA signature, section hashes, alignment, manifest, DEX checksums')
