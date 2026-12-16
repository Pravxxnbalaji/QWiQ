"""Build a small Android 7+ HTTPS launcher without Android SDK dependencies."""
import struct,hashlib,zlib,zipfile,io,datetime,sys
from pathlib import Path
from cryptography import x509
from cryptography.hazmat.primitives import hashes,serialization
from cryptography.hazmat.primitives.asymmetric import rsa,padding
from cryptography.x509.oid import NameOID
def pack(fmt,*x):return struct.pack('<'+fmt,*x)
def I(*x):return pack('I'*len(x),*x)
def H(*x):return pack('H'*len(x),*x)
def Q(x):return pack('Q',x)
def pad(b):return b+b'\0'*(-len(b)%4)
def length(b):return I(len(b))+b
def sha(b):return hashlib.sha256(b).digest()
def ul(n):return bytes([(n&127)|(128 if n>=128 else 0)])+(ul(n>>7) if n>=128 else b'')
pkg='app.qwiq.storefront'
url='https://qwiq-iota.vercel.app/'
A='Landroid/app/Activity;';B='Landroid/os/Bundle;';C='Lapp/qwiq/storefront/MainActivity;'
T='Landroid/content/Intent;';S='Ljava/lang/String;';U='Landroid/net/Uri;';V='V'
action='android.intent.action.VIEW'
def dex():
 ms=[(A,'<init>',V,()),(A,'onCreate',V,(B,)),(A,'startActivity',V,(T,)),(A,'finish',V,()),(T,'<init>',V,(S,U)),(U,'parse',U,(S,)),(C,'<init>',V,()),(C,'onCreate',V,(B,))]
 types=sorted([A,B,C,T,S,U,V]);ti=types.index
 protos=sorted(set((r,args) for _,_,r,args in ms),key=lambda a:(ti(a[0]),list(map(ti,a[1]))))
 def short(p):return p[0][0]+'L'*len(p[1])
 strings=sorted(set(types+[short(p) for p in protos]+[m[1] for m in ms]+[url,action]));si=strings.index
 methods=sorted(ms,key=lambda m:(ti(m[0]),si(m[1]),protos.index(m[2:])))
 mi=lambda i:methods.index(ms[i])
 so=112;to=so+len(strings)*4;po=to+len(types)*4;mo=po+len(protos)*12;co=mo+len(ms)*8;start=co+32
 b=bytearray(start)
 def add(blob):
  pos=len(b);b.extend(blob);return pos
 sections=[(0,1,0),(1,len(strings),so),(2,len(types),to),(3,len(protos),po),(5,len(ms),mo),(6,1,co),(0x2002,len(strings),start)]
 for i,s in enumerate(strings):struct.pack_into('<I',b,so+i*4,add(ul(len(s))+s.encode()+b'\0'))
 for i,t in enumerate(types):struct.pack_into('<I',b,to+4*i,si(t))
 b=bytearray(pad(bytes(b)));lists={}
 for i,p in enumerate(protos):
  args=p[1]
  if args and args not in lists:lists[args]=add(pad(I(len(args))+H(*map(ti,args))))
  struct.pack_into('<III',b,po+12*i,si(short(p)),ti(p[0]),lists.get(args,0))
 sections.append((0x1001,len(lists),min(lists.values())))
 for i,m in enumerate(methods):struct.pack_into('<HHI',b,mo+i*8,ti(m[0]),protos.index(m[2:]),si(m[1]))
 def code(reg,ins,outs,words):return add(pad(H(reg,ins,outs,0)+I(0,len(words))+H(*words)))
 ctor=code(1,1,1,[0x1070,mi(0),0,14])
 # v3 = this, v4 = Bundle. Launch fixed HTTPS URL and finish.
 create=code(5,2,3,[0x206f,mi(1),0x43,0x001a,si(url),0x1071,mi(5),0,0x000c,0x011a,si(action),0x0222,ti(T),0x3070,mi(4),0x012,0x206e,mi(2),0x23,0x106e,mi(3),3,14])
 sections.append((0x2001,2,ctor))
 data=add(bytes([0,0,1,1])+ul(mi(6))+ul(0x10001)+ul(ctor)+ul(mi(7))+ul(4)+ul(create))
 sections.append((0x2000,1,data))
 b[co:start]=I(ti(C),1,ti(A),0,0xffffffff,0,data,0)
 b=bytearray(pad(bytes(b)));off=len(b);sections.append((0x1000,1,off))
 add(I(len(sections))+b''.join(H(k,0)+I(n,o) for k,n,o in sections))
 b[:8]=b'dex\n035\0';b[32:112]=I(len(b),112,0x12345678,0,0,off,len(strings),so,len(types),to,len(protos),po,0,0,len(ms),mo,1,co,len(b)-start,start)
 b[12:32]=hashlib.sha1(b[32:]).digest();b[8:12]=I(zlib.adler32(b[12:]));return bytes(b)
def chunk(kind,head,body):return H(kind,len(head)+8)+I(len(head)+len(body)+8)+head+body
def pool(strings):
 values=b'';offsets=[]
 for s in strings:
  offsets.append(len(values));values+=H(len(s))+s.encode('utf-16le')+H(0)
 return chunk(1,I(len(strings),0,0,28+4*len(strings),0),I(*offsets)+pad(values))
def resources():
 types=pool(['drawable']);keys=pool(['icon'])
 header=I(127)+pkg.encode('utf-16le').ljust(256,b'\0')+I(288,1,288+len(types),1,0)
 spec=chunk(514,I(1,1),I(0))
 entry=H(8,0)+I(0)+H(8,0x300)+I(0)
 config=I(64)+bytes(60)
 typ=chunk(513,I(1,1,24+len(config))+config,I(0)+entry)
 return chunk(2,I(1),pool(['res/drawable/icon.png'])+chunk(512,header,types+keys+spec+typ))
def manifest():
 attrs={'label':0x1010001,'icon':0x1010002,'name':0x1010003,'exported':0x1010010,'minSdkVersion':0x101020c,'versionCode':0x101021b,'versionName':0x101021c,'targetSdkVersion':0x1010270}
 strings=list(attrs);none=0xffffffff
 def idx(s):
  if s not in strings:strings.append(s)
  return strings.index(s)
 prefix=idx('android');ns=idx('http://schemas.android.com/apk/res/android')
 def node(t,body):return chunk(t,I(1,none),body)
 def tag(name,properties={},kids=b''):
  n=idx(name);at=b''
  for key,value in sorted(properties.items(),key=lambda kv:attrs.get(kv[0],0)):
   if isinstance(value,str):raw=val=idx(value);kind=3
   else:raw=none;kind,val=value
   at+=I(ns if key in attrs else none,idx(key),raw)+H(8,kind<<8)+I(val)
  return node(258,I(none,n)+H(20,20,len(properties),0,0,0)+at)+kids+node(259,I(none,n))
 filt=tag('intent-filter',{},tag('action',{'name':'android.intent.action.MAIN'})+tag('category',{'name':'android.intent.category.LAUNCHER'}))
 activity=tag('activity',{'name':pkg+'.MainActivity','exported':(18,0xffffffff)},filt)
 app=tag('application',{'label':'QWiQ','icon':(1,0x7f010000)},activity)
 sdk=tag('uses-sdk',{'minSdkVersion':(16,24),'targetSdkVersion':(16,35)})
 body=tag('manifest',{'package':pkg,'versionCode':(16,26),'versionName':'1.0'},sdk+app)
 return chunk(3,b'',pool(strings)+chunk(384,b'',I(*attrs.values()))+node(256,I(prefix,ns))+body+node(257,I(prefix,ns)))
def digest(parts):
 chunks=[sha(b'\xa5'+length(part[i:i+1048576])) for part in parts for i in range(0,len(part),1048576)]
 return sha(b'\x5a'+I(len(chunks))+b''.join(chunks))
def build(path):
 buf=io.BytesIO()
 with zipfile.ZipFile(buf,'w') as z:
  for name,data in [('AndroidManifest.xml',manifest()),('resources.arsc',resources()),('res/drawable/icon.png',Path('public/assets/icon-192.png').read_bytes()),('classes.dex',dex())]:
   item=zipfile.ZipInfo(name,(2026,12,17,0,0,0));size=(-(buf.tell()+30+len(name)))%4
   if size:item.extra=H(0xcafe,size)+bytes(size)
   z.writestr(item,data)
 raw=buf.getvalue();cd=struct.unpack_from('<I',raw,-6)[0];parts=[raw[:cd],raw[cd:-22],raw[-22:]]
 key=rsa.generate_private_key(public_exponent=65537,key_size=3072)
 subject=x509.Name([x509.NameAttribute(NameOID.COMMON_NAME,'QWiQ personal launcher')])
 cert=x509.CertificateBuilder().subject_name(subject).issuer_name(subject).public_key(key.public_key()).serial_number(x509.random_serial_number()).not_valid_before(datetime.datetime(2025,1,1)).not_valid_after(datetime.datetime(2055,1,1)).sign(key,hashes.SHA256())
 der=serialization.Encoding.DER
 pub=key.public_key().public_bytes(der,serialization.PublicFormat.SubjectPublicKeyInfo)
 alg=I(0x0103)
 data=length(length(alg+length(digest(parts))))+length(length(cert.public_bytes(der)))+I(0)
 sig=key.sign(data,padding.PKCS1v15(),hashes.SHA256())
 signer=length(data)+length(length(alg+length(sig)))+length(pub)
 pair=I(0x7109871a)+length(length(signer))
 n=8+len(pair)+24
 block=Q(n)+Q(len(pair))+pair+Q(n)+b'APK Sig Block 42'
 path.write_bytes(parts[0]+block+parts[1]+parts[2][:16]+I(cd+len(block))+H(0))
if __name__=='__main__':build(Path(sys.argv[1]))
