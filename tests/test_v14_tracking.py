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
        def post(client,route,body):return client.post('/api/'+route,headers=HEADERS,json=body)
        assert post(c,'commerce/address',{'label':'Sample','name':'Example','line':'Example street','city':'Example city','postal':'000000','state':'Example state','country':'India','drop':'12.97160, 77.59460'}).status_code==200
        saved=c.get('/api/commerce').json()['addresses'][0]
        assert saved['state']=='Example state' and saved['country']=='India'
        addr=c.get('/api/commerce').json()['addresses'][0]['id']
        rev=c.get('/api/account').json()['revision']
        unpinned=post(c,'commerce/address',{'label':'Manual','name':'Example','line':'Sample street','city':'Demo city','postal':'000001'}).json()['addressId']
        assert post(c,'commerce/checkout',{'address':unpinned,'revision':rev,'method':'cod'}).status_code==400
        bad={'address':addr,'revision':rev,'method':'demo','shipping':'Standard','orderGPS':{'lat':5,'lon':6,'consent':False}}
        assert post(c,'commerce/checkout',bad).status_code==400
        checkout={'address':unpinned,'shipping':'Standard','routeConsent':'yes','orderGPS':{'lat':17,'lon':78,'consent':True}}
        assert post(c,'commerce/checkout',{**checkout,'method':'unknown','revision':rev}).status_code==400
        for mode in ('cod','upi','card','netbanking','wallet'):
            result=post(c,'commerce/checkout',{**checkout,'method':mode,'revision':rev})
            assert result.status_code==200,result.text
            order=next(o for o in c.get('/api/commerce').json()['orders'] if o['id']==result.json()['id'])
            track=post(c,'commerce/tracking',{'id':result.json()['id']}).json()
            assert track['lines']==[{'id':line['id'],'quantity':line['quantity']} for line in order['lines']]
            assert all(item['id'] in cloud.SEED for item in track['lines'])
            assert track['routeConsent'] and track['destination']['lat']==17
            assert order['method']==mode and order['payment']==result.json()['payment']
            assert order['status']=='Placed' and result.json()['gateway'] is None
            refill=post(c,'agent/chat',{'question':'Add cheapest wireless mouse to cart','revision':result.json()['account']['revision']})
            rev=refill.json()['account']['revision']
        print('PASS five simulated checkout methods and invalid method rejection')
        r=post(c,'commerce/checkout',{'address':addr,'revision':rev,'method':'demo','shipping':'Standard'});assert r.status_code==200,r.text
        oid=r.json()['id'];req={'id':oid,'action':'save','lat':12.34,'lon':45.67,'label':'Sample point','consent':True}
        assert post(c,'commerce/tracking',{'id':oid}).json()['destination']['lat']==12.9716
        assert post(other,'commerce/tracking',{'id':oid}).status_code==401
        assert post(c,'commerce/tracking',{**req,'consent':False}).status_code==400
        assert post(c,'commerce/tracking',{**req,'lat':100}).status_code==400
        assert post(c,'commerce/tracking',req).json()['destination']['lat']==12.34
        assert post(c,'manage/tracking',{'id':oid}).status_code==403
        with a.connect() as conn:
            salt='ab'*16
            conn.execute("INSERT INTO users(email,name,salt,password_hash,state,email_verified,verification_method,auth_v13_verified) VALUES(?,?,?,?,?,1,'verified',1)",('second@example.test','Owner',salt,a.pw_hash('Owner#123',salt),json.dumps(a.empty('Owner'))))
        assert post(other,'login',{'email':'second@example.test','password':'Owner#123'}).status_code==200
        assert post(other,'commerce/tracking',{'id':oid}).status_code==404
        assert post(c,'manage/tracking',{'id':oid}).status_code==403
        with a.connect() as conn:
            uid=conn.execute('SELECT id FROM users WHERE email=?',('second@example.test',)).fetchone()[0];assert conn.execute('SELECT role FROM staff WHERE user_id=?',(uid,)).fetchone()[0]=='admin'
        gps={**req,'action':'gps'}
        assert post(other,'manage/tracking',gps).status_code==403
        with a.connect() as conn:
            import commerce
            commerce.event(conn,oid,'Dispatched')
        assert post(c,'commerce/tracking',gps).status_code==403
        assert post(c,'commerce/tracking',{**req,'action':'origin'}).status_code==403
        assert post(other,'manage/tracking',{**req,'action':'origin'}).json()['origin']['lat']==12.34
        gps.update(transport='plane',eta='2027-01-06T12:00:00Z')
        assert post(other,'manage/tracking',gps).json()['checkpoint']['gps'] is True
        assert post(c,'commerce/tracking',{'id':oid}).json()['checkpoint']['gps'] is True
        estimate=post(c,'commerce/tracking',{'id':oid}).json()['estimate']
        assert estimate['mode']=='plane' and estimate['confirmed'] and '2027-01-06' in estimate['eta']
        print('PASS active parcel GPS permission and dispatch checks')
        assert post(other,'manage/tracking',req).json()['checkpoint']['lat']==12.34
        assert post(other,'manage/tracking',{'id':oid}).json()['destination'] is None
        assert post(c,'commerce/tracking',{'id':oid}).json()['checkpoint']['lat']==12.34
        assert post(c,'commerce/tracking',{'id':oid,'action':'remove'}).json()['destination'] is None
        print('PASS v14: checkout, order ownership, anonymous denial, cross-account denial, admin denial, coordinate validation, consent, manual checkpoint and removal')
        guest=TestClient(cloud.app,base_url=BASE)
        customer={'email':'fresh@example.test','name':'Fresh','password':'Secure#345'}
        with patch.dict(os.environ,{'VERCEL':'1'}):
            assert post(guest,'otp/login/request',customer).status_code==410
            assert post(guest,'customer/signup',{**customer,'email':'second@example.test'}).status_code==409
            signup=post(guest,'customer/signup',customer)
            assert signup.status_code==200,signup.text
            assert not signup.json()['user']['email_verified']
            assert guest.get('/api/account').json()['user']['role']=='customer'
            assert guest.get('/api/manage').status_code==403
            assert post(guest,'logout',{}).status_code==200
            assert guest.get('/api/account').json()['user'] is None
            assert post(guest,'login',customer).status_code==200
            restored=guest.get('/api/account')
            assert restored.json()['user']['email']==customer['email'] and 'Max-Age=31536000' in restored.headers['set-cookie']
        print('PASS password-only signup, persistent session, logout and staff separation')
        guest.close();c.close();other.close();cloud.READY=False
print('PASS configured gateway with SQLite stand-in without email codes: weak password, secure cookie, account isolation, persistent cart, logout/login, retired endpoints')
# Verify the deterministic SQL translations, not a live PG execution.
assert 'GENERATED BY DEFAULT AS IDENTITY' in cloud_db.translate('CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT)')
assert 'BYTEA' in cloud_db.translate('CREATE TABLE IF NOT EXISTS media(id TEXT PRIMARY KEY,bytes BLOB)')
assert cloud_db.translate('INSERT OR IGNORE INTO listings VALUES(?,NULL,?,99)')=='INSERT INTO listings(id,owner,data,stock) VALUES(%s,NULL,%s,99) ON CONFLICT DO NOTHING'
assert 'BIGINT' in cloud_db.translate('CREATE TABLE IF NOT EXISTS coupons(expires INTEGER)')
assert cloud_db.translate('SELECT * FROM listings ORDER BY rowid')=='SELECT * FROM listings ORDER BY sort_id'
assert cloud_db.translate('UPDATE sessions SET expires=min(expires,?)')=='UPDATE sessions SET expires=LEAST(expires,%s)'
print('PASS SQL translation assertions (live PostgreSQL not tested)')
