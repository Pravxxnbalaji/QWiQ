"""Offline API tests using ephemeral RSA keys and disposable SQLite."""
import os,sys,pathlib,secrets,tempfile,time,sqlite3,jwt
from unittest.mock import patch
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
from api import index as cloud
import account_db as a,google_login as g
base='https://qwiq.example'
cid='123-test.apps.googleusercontent.com'
key=rsa.generate_private_key(public_exponent=65537,key_size=2048)
with tempfile.TemporaryDirectory() as tmp:
    def connect():
        c=sqlite3.connect(tmp+'/test.db',factory=a.ClosingConnection)
        c.row_factory=sqlite3.Row
        c.execute('PRAGMA foreign_keys=ON')
        return c
    with patch.object(a,'connect',connect),patch.object(cloud,'configured',return_value=True),patch.dict(os.environ,{'AUTH_SECRET':secrets.token_hex(48),'GOOGLE_CLIENT_ID':'','AUTH_PILOT_EMAIL':'','EMAIL_FROM':''},clear=True),patch.object(g,'signing_key',return_value=key.public_key()):
        c=TestClient(cloud.app,base_url=base,headers={'origin':base})
        def start():
            return c.post('/api/google/start',json={}).json()
        assert start()=={'enabled':False}
        os.environ['GOOGLE_CLIENT_ID']=cid
        assert c.post('/api/google/start',json={},headers={'origin':'https://other.example'}).status_code==403
        def credential(**changes):
            now=int(time.time())
            data=dict(iss='https://accounts.google.com',aud=cid,sub='test-subject',email='demo@gmail.com',email_verified=True,iat=now,exp=now+300,nonce=start()['nonce'])
            data.update(changes)
            return jwt.encode(data,key,algorithm='RS256')
        def verify(token,link=False):
            return c.post('/api/google/verify',json={'credential':token,'link':link})
        for invalid in [dict(exp=1),dict(iss='example'),dict(aud='wrong'),dict(email_verified=False),dict(nonce='a'*43),dict(email='external@example.test')]:
            assert verify(credential(**invalid)).status_code==403
        with patch.dict(os.environ,{'GOOGLE_PILOT_EMAIL':'other@example.test'}):
            assert verify(credential()).status_code==403
        os.environ.update(AUTH_PILOT_EMAIL='other@example.test',EMAIL_FROM='QWiQ <onboarding@resend.dev>')
        assert c.post('/api/otp/login/request',json={'email':'demo@gmail.com'}).status_code==410
        token=credential()
        binding=c.cookies.get('__Host-qwiq_google')
        response=verify(token)
        assert response.status_code==200 and response.json()['user']['role']=='customer'
        assert 'HttpOnly' in response.headers['set-cookie'] and 'Secure' in response.headers['set-cookie']
        c.cookies.set('__Host-qwiq_google',binding,domain='qwiq.example',path='/')
        assert verify(token).status_code==403
        c.cookies.clear()
        assert verify(credential()).status_code==200
        assert c.get('/api/account').json()['user']['email_verified']
        with connect() as db:
            db.execute('DELETE FROM google_identities')
        assert verify(credential()).status_code==403
        assert verify(credential(),True).status_code==200
        with connect() as db:
            assert db.execute('SELECT count(*) FROM users').fetchone()[0]==1
            db.execute('UPDATE users SET suspended=1')
        assert verify(credential()).status_code==403
        with patch.dict(os.environ,{'QWIQ_BOOTSTRAP_ADMIN_EMAIL':'owner@gmail.com'}):
            secret='A1!'+secrets.token_hex(6)
            def studio(who,sub):
                return c.post('/api/google/verify',json={'credential':credential(email=who,sub=sub),'newPassword':secret})
            assert studio('guest@gmail.com','guest').status_code==403
            response=studio('owner@gmail.com','owner')
            assert response.status_code==200 and response.json()['user']['role']=='admin'
            c.cookies.clear()
            assert c.post('/api/login',json={'email':'owner@gmail.com','password':secret}).json()['user']['role']=='admin'
print('PASS offline Google login, replay, claims, pilot, linking, session and suspension')
