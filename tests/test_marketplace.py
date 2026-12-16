import os,sys,pathlib,sqlite3,tempfile,time,json
from unittest.mock import patch
from fastapi.testclient import TestClient
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
from api import index as cloud
import account_db as a,real_auth
BASE='https://qwiq.example';HEADERS={'Origin':BASE}
with tempfile.TemporaryDirectory() as t:
    db=pathlib.Path(t)/'test.sqlite3'
    def connect():
        c=sqlite3.connect(db,timeout=10,factory=a.ClosingConnection);c.row_factory=sqlite3.Row;c.execute('PRAGMA foreign_keys=ON');return c
    with patch.object(a,'connect',connect),patch.object(cloud,'configured',return_value=True),patch.dict(os.environ,{'AUTH_SECRET':'a'*48,'OTP_HASH_SECRET':'b'*48,'RESEND_API_KEY':'test-key','EMAIL_FROM':'QWiQ <otp@example.test>'}):
        cloud.READY=False;client=TestClient(cloud.app,base_url=BASE);device=TestClient(cloud.app,base_url=BASE);other=TestClient(cloud.app,base_url=BASE);codes=[]
        def post(c,path,p):return c.post('/api/'+path,headers=HEADERS,json=p)
        def register(c,email):
            r=post(c,'customer/signup',{'email':email,'name':'Test member','password':'Good!123'});assert r.status_code==200,r.text
        with patch.dict(os.environ,{'VERCEL':'1'}):
            register(client,'owner@example.test');register(other,'shopper@example.test')
            assert client.get('/api/manage').status_code==403
            assert not client.get('/api/cloud-status').json()['email_login']
            assert post(device,'login',{'email':'owner@example.test','password':'Wrong!123'}).status_code==401
            r=post(device,'login',{'email':'owner@example.test','password':'Good!123'})
            assert r.status_code==200 and 'HttpOnly' in r.headers['set-cookie']
            r=client.get('/api/account/devices').json()['sessions'];assert len(r)==2 and sum(x['current'] for x in r)==1
            rid=next(x['id'] for x in r if not x['current']);assert post(other,'account/devices',{'id':rid}).status_code==404
            assert post(client,'account/devices',{'id':rid}).status_code==200;assert device.get('/api/account').json()=={'user':None}
            r=post(client,'account/preferences',{'language':'te','recent':['shoe-nike','unknown']});assert r.status_code==200 and r.json()['recent']==['shoe-nike']
            assert other.get('/api/account/preferences').json()['recent']==[]
            assert post(client,'account/preferences',{'personalize':False}).json()['recent']==[]
            assert post(client,'account/preferences',{'language':'invalid'}).status_code==400
            with connect() as c:c.execute('INSERT INTO staff VALUES(?,?)',(c.execute('SELECT id FROM users WHERE email=?',('owner@example.test',)).fetchone()['id'],'admin'))
            assert client.get('/api/manage').status_code==403
            with connect() as c:c.execute("UPDATE users SET email_verified=1,auth_v13_verified=1,verification_method='verified' WHERE email='owner@example.test'")
            r=client.get('/api/manage');assert r.status_code==200,r.text;assert r.json()['role']=='admin' and len(r.json()['products'])==221
            assert other.get('/api/manage').status_code==403
            assert next(x for x in r.json()['products'] if x['id']=='shoe-nike')['images'][0]=='assets/preview-shoe-nike.webp'
            product=next(x for x in r.json()['products'] if x['id']=='v12-toys-1');edit={**product,'stock':12};r=post(client,'manage/product',edit);assert r.status_code==200,r.text
            assert post(other,'manage/product',edit).status_code==403
        client.close();device.close();other.close();cloud.READY=False
print('PASS password login and wrong-password rejection, session isolation/revocation, preferences, privacy, admin gate and product update (SQLite stand-in, password only)')
for p in a.CAT:
    assert p['images'] and all(((ROOT/'public'/v).is_file() or (p['id'].startswith(('v18-','v24-')) and v.startswith('https://') and v in json.loads((ROOT/'photo-options.json').read_text())[str(a.CAT.index(p))])) for v in p['images']),p['id']
assert len(a.CAT)==221
print('PASS all 221 seed records have local or explicitly reviewed remote image references')
