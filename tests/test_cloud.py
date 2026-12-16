import os,sys,json,sqlite3,tempfile,pathlib
from unittest.mock import patch
from fastapi.testclient import TestClient
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
from api import index as cloud
import account_db as a,cloud_db,real_auth
BASE='https://qwiq.example';HEADERS={'Origin':BASE}
with TestClient(cloud.app,base_url=BASE) as c:
    assert c.get('/api/cloud-status').json()['accounts'] is False
    assert c.get('/api/index?route=catalog').status_code==200
    assert len(cloud.SEED)==221 and len({p['category'] for p in cloud.SEED.values()})==27
    def chat(q,**kw):
        r=c.post('/api/index?route=agent/chat',headers=HEADERS,json={'question':q,**kw});assert r.status_code==200,r.text;return r.json()
    assert 'Hi!' in chat('Hi')['answer']
    assert chat('Compare laptops under ₹60000')['tool']=='compare'
    mouse=chat('Add cheapest wireless mouse to cart');assert mouse['actions'][0]['quantity']==1
    kit=chat('Build ESP32 kit under ₹2000');assert sum(x['price'] for x in kit['products'])<=2000
    assert len(chat('Add bundle to cart',context=kit['context'])['actions'])>=5
    assert not chat('Do not add a mouse to cart')['actions']
    assert c.post('/api/register',headers=HEADERS,json={}).status_code==410
    assert c.post('/api/agent/chat',headers={'Origin':'https://wrong.example'},json={'question':'Hi'}).status_code==403
    assert c.get('/api/account').json()=={'user':None}
print('PASS guest gateway: catalogue, greetings, comparisons, cart, bundle, origin and unavailable signup')
# Test configured gateway business logic with disposable SQLite and intercepted email,
# NOT a real PostgreSQL test. Never create a DB inside the deployable public tree.
with tempfile.TemporaryDirectory() as temp:
    db=pathlib.Path(temp)/'test.sqlite3'
    def connect():
        x=sqlite3.connect(db,timeout=10,factory=a.ClosingConnection);x.row_factory=sqlite3.Row;x.execute('PRAGMA foreign_keys=ON');return x
    with patch.object(a,'connect',connect),patch.object(cloud,'configured',return_value=True),patch.dict(os.environ,{'AUTH_SECRET':'a'*48}):
        cloud.READY=False
        c=TestClient(cloud.app,base_url=BASE);other=TestClient(cloud.app,base_url=BASE)
        assert c.get('/api/cloud-status').json()['accounts'] is True
        os.environ["QWIQ_BOOTSTRAP_ADMIN_EMAIL"]="second@example.test"
        for route in ('otp/request','otp/login/request','otp/login/verify','register','webhooks/resend'):
            assert c.post('/api/'+route,headers=HEADERS,json={'email':'second@example.test'}).status_code==410
        p={'name':'Test shopper','email':'test@example.test','password':'Good!123'}
        assert c.post('/api/customer/signup',headers=HEADERS,json={**p,'password':'weak'}).status_code==400
        r=c.post('/api/customer/signup',headers=HEADERS,json=p);assert r.status_code==200,r.text
        assert 'Secure' in r.headers['set-cookie'] and 'HttpOnly' in r.headers['set-cookie'];assert r.json()['user']['email_verified'] is False
        assert other.get('/api/account').json()=={'user':None}
        assert c.get('/api/account').json()['user']['email']=='test@example.test'
        r=c.post('/api/agent/chat',headers=HEADERS,json={'question':'Add cheapest wireless mouse to cart','revision':0});assert r.status_code==200,r.text
        assert len(r.json()['account']['state']['cart'])==1;cid=r.json()['conversation']
        assert other.post('/api/agent/messages',headers=HEADERS,json={'conversation':cid}).status_code==401
        assert c.post('/api/logout',headers=HEADERS,json={}).status_code==200
        assert c.get('/api/account').json()=={'user':None}
        assert c.post('/api/login',headers=HEADERS,json={'email':p['email'],'password':p['password']}).status_code==200
        assert len(c.get('/api/account').json()['state']['cart'])==1
        assert c.post('/api/customer/signup',headers=HEADERS,json=p).status_code==409
        c.close();other.close();cloud.READY=False
print('PASS account persistence and retired login routes')
