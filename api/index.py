"""Vercel ASGI gateway for QWiQ. Guest mode does not need credentials.
Cloud data is never stored on the function's ephemeral filesystem.
"""
import os,sys,pathlib,json,time,threading,hashlib,logging,re
from urllib.parse import urlsplit
from fastapi import FastAPI,Request
from fastapi.responses import JSONResponse,Response
from starlette.concurrency import run_in_threadpool
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
os.environ['QWIQ_CLOUD_MODE']='1'
os.environ['QWIQ_PUBLIC_DEPLOYMENT']='1'
# This release intentionally cannot use any payment gateway.
for k in ('RAZORPAY_KEY_ID','RAZORPAY_KEY_SECRET','RAZORPAY_WEBHOOK_SECRET'):os.environ.pop(k,None)
import account_db as a,management_db as m,commerce,agent,intelligence,security,member_sessions,real_auth,conversation_ai
import tracking
app=FastAPI(docs_url=None,redoc_url=None,openapi_url=None)
LOCK=threading.Lock();READY=False
SEED={p['id']:{**p,'stock':99} for p in a.CAT}
LOG=logging.getLogger('qwiq-cloud')

def configured():return os.getenv('QWIQ_ENABLE_CLOUD_PREVIEW')=='1' and bool(os.getenv('QWIQ_DATABASE_URL'))
def db_ready():
    global READY
    if READY:return
    with LOCK:
        if READY:return
        # A completed deployment already initialized this database. Avoid
        # running all seed queries again on every cold worker.
        if os.getenv('QWIQ_DATABASE_URL'):
            with a.connect() as c:
                if c.execute("SELECT to_regclass('public.auth_v13_schema') IS NOT NULL AND to_regclass('public.cloud_rate_limits') IS NOT NULL AS installed").fetchone()['installed']:
                    if c.execute("SELECT 1 FROM auth_v13_schema WHERE version=13").fetchone():
                        # Add missing seed listings once per release on older installations.
                        c.execute('CREATE TABLE IF NOT EXISTS catalogue_versions(version TEXT PRIMARY KEY)')
                        if c.execute("INSERT INTO catalogue_versions VALUES('v27') ON CONFLICT(version) DO NOTHING RETURNING version").fetchone():
                            c.executemany('INSERT OR IGNORE INTO listings VALUES(?,NULL,?,99)',[(p['id'],json.dumps(p)) for p in m.BASE])
                            c.executemany('INSERT OR IGNORE INTO brand_cards VALUES(?,?,?)',[(b['name'],b['image'],b['category']) for b in m.BRANDS])
                        READY=True
                        return
        a.init()
        with a.connect() as c:
            member_sessions.init(c)
            real_auth.init(c)
            c.execute('CREATE TABLE IF NOT EXISTS cloud_rate_limits(key TEXT PRIMARY KEY, "window" BIGINT NOT NULL, hits BIGINT NOT NULL)')
        READY=True

def ip_for(req):
    # Vercel sets x-vercel-forwarded-for. Do not trust arbitrary X-Forwarded-For.
    v=req.headers.get('x-vercel-forwarded-for','') if os.getenv('VERCEL') else ''
    return v.split(',')[0].strip()[:80] or (req.client.host if req.client else 'unknown')

def limit(ip,group,maximum,seconds=60):
    if not configured():return security.allow(ip,group,maximum,seconds)
    bucket=hashlib.sha256((group+'|'+ip).encode()).hexdigest();window=int(time.time())//seconds
    with a.connect() as c:
        c.execute('BEGIN IMMEDIATE')
        r=c.execute('SELECT "window",hits FROM cloud_rate_limits WHERE key=?',(bucket,)).fetchone()
        n=int(r['hits'])+1 if r and r['window']==window else 1
        if n>maximum:return False
        c.execute('INSERT INTO cloud_rate_limits VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET "window"=excluded."window",hits=excluded.hits',(bucket,window,n))
        return True

def result(data,status=200,cookie=None):
    headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}
    if cookie:headers['Set-Cookie']=cookie+'; Secure'
    return JSONResponse(data,status_code=status,headers=headers)

def catalog_response(rows,brands,campaign=None):
    body='window.QWIQ_CATALOG='+json.dumps(rows,ensure_ascii=True)+';\nwindow.QWIQ_BRANDS='+json.dumps(brands,ensure_ascii=True)+';\nwindow.QWIQ_CAMPAIGN='+json.dumps(campaign,ensure_ascii=True)+';'
    return Response(body,media_type='application/javascript',headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})

def guest_chat(p):
    q=p.get('question');mode=p.get('mode','Shop');prior=p.get('context',[])
    if not isinstance(q,str) or not 1<=len(q.strip())<=1500 or mode not in agent.MODES or not isinstance(prior,list) or len(prior)>12 or not all(isinstance(x,str) for x in prior):raise a.Problem(400,'Invalid message.')
    state=a.clean_state(p.get('guest',{}),a.empty('Guest'),SEED)
    answer,products,actions,tool=agent.answer(q,SEED,state,prior,mode,False)
    answer=conversation_ai.respond(q,p.get('history',[]),products,answer,tool,False)
    if tool=='orders':answer='Cloud accounts are not configured; no server order history is available.';actions=[]
    if tool=='coupons':answer='Sample coupon QWIQ10 is available for demonstration checkout only.';actions=[]
    return {'answer':answer,'products':products,'context':[p['id'] for p in products] or prior,'actions':actions,'account':None,'conversation':None,'tool':tool,'mode':mode}

def check_origin(req):
    host=req.headers.get('host','')
    origin=req.headers.get('origin','')
    local=os.getenv('QWIQ_LOCAL_DEV')=='1' and not os.getenv('VERCEL') and re.fullmatch(r'(127\.0\.0\.1|localhost)(:\d+)?',host)
    if not host or origin not in (['https://'+host,'http://'+host] if local else ['https://'+host]) or req.headers.get('sec-fetch-site','') in ('cross-site','same-site'):raise a.Problem(403,'Cross-origin request rejected.')

@app.api_route('/api/index',methods=['GET','POST'])
@app.api_route('/api/{path:path}',methods=['GET','POST'])
@app.api_route('/{path:path}',methods=['GET','POST'])
async def handle(req:Request,path:str='index'):
    # Rewrite targets can retain the source path or expose a route query parameter.
    route=path.strip('/')
    if route.startswith('api/'):route=route[4:]
    if route=='index':route=req.query_params.get('route','').strip('/')
    if not re.fullmatch(r'[a-zA-Z0-9_/-]{1,160}',route):return result({'error':'Not found'},404)
    method=req.method;token=req.cookies.get('qwiq_session');ip=ip_for(req)
    try:
        if route.startswith('otp/') or route in ('register','webhooks/resend'):
            return result({'error':'Use email and password.'},410)
        if method=='POST':
            check_origin(req)
            if req.headers.get('content-type','').split(';')[0]!='application/json':raise a.Problem(415,'JSON required.')
            maximum=3_000_000 if route=='manage/upload' else 262_144
            chunks=[];size=0
            async for chunk in req.stream():
                size+=len(chunk)
                if size>maximum:raise a.Problem(413,'Request too large.')
                chunks.append(chunk)
            p=json.loads(b''.join(chunks))
            if not isinstance(p,dict):raise a.Problem(400,'Invalid request.')
        else:p={}
        if route in ('google/start','google/verify'):
            if method!='POST':raise a.Problem(405,'POST required.')
            return await run_in_threadpool(google_api,route,p,req.cookies.get('__Host-qwiq_google'),token,ip,req.headers.get('user-agent','')[:250])
        return await run_in_threadpool(dispatch_sync,route,method,p,token,ip,req.headers.get('user-agent','')[:250])
    except a.Problem as e:return result({'error':e.message},e.status)
    except (ValueError,TypeError,KeyError,AttributeError,RecursionError,OverflowError):return result({'error':'Invalid request.'},400)
    except Exception as e:
        LOG.error('QWiQ cloud request failed: %s',type(e).__name__)
        return result({'error':'Cloud service unavailable. Check server configuration.'},503)


def dispatch_sync(route,method,p,token,ip,ua=''):
    # Public seed catalogue is always available, even during missing DB config.
    if route=='catalog' and method=='GET':
        if configured():
            db_ready();rows,brands,campaign=m.public_catalog();return catalog_response(rows,brands,campaign)
        return catalog_response(list(SEED.values()),m.BRANDS)
    if route in ('status','cloud-status','healthz') and method=='GET':
        if configured():
            db_ready()
            with a.connect() as c:c.execute('SELECT 1').fetchone()
        return result({'status':'preview','version':'13.0-auth-preview','accounts':configured(),'signup':configured(),'support_email':os.getenv('SUPPORT_EMAIL',''),'email_login':False,'ai':configured() and bool(os.getenv('GROQ_API_KEY')),'database_configured':configured()})
    if configured():db_ready()
    group,cap,window=('auth',10,60) if route in ('login','customer/signup') else ('ai',12,60) if route in ('agent/chat','assist') else ('read',180,60) if method=='GET' else ('write',90,60)
    if not limit(ip,group,cap,window):raise a.Problem(429,'Request limit reached. Retry later.')
    if not configured():
        if route=='account' and method=='GET':return result({'user':None})
        if route=='agent/chat' and method=='POST':return result(guest_chat(p))
        raise a.Problem(503,'Cloud database is not configured. Continue as guest.')
    if route=='agent/chat' and method=='POST' and p.get('online') is True and os.getenv('GROQ_API_KEY'):
        if not limit('global','groq-daily',200,86400) or not limit(ip,'groq-hourly',40,3600):raise a.Problem(429,'Online AI quota reached. Turn off online AI to keep shopping locally.')
    if route=='customer/signup' and method=='POST':
        data,cookie=real_auth.password_signup(p,token,ip,ua);return result(data,cookie=cookie)
    if route=='login' and method=='POST':
        data,cookie=real_auth.password_login(p,token,ip,ua);return result(data,cookie=cookie)
    if route=='account/security':
        data=real_auth.self_service(p,token,method);return result(data,cookie='qwiq_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' if method=='POST' else None)
    if route in ('commerce/tracking','manage/tracking') and method=='POST':return result(tracking.dispatch(route,p,token))
    if route=='manage/auth':return result(real_auth.admin(p,token,method))
    if route=='account/devices':return result(member_sessions.devices(p,token,method))
    if route=='account/preferences':return result(member_sessions.preferences(p,token,method))
    if route.startswith('agent/') and method=='POST':status,data,cookie=agent.dispatch('/api/'+route,method,p,token,ip)
    elif route in ('account','logout','state','checkout'):status,data,cookie=a.dispatch('/api/'+route,method,p,token,ip)
    elif route=='manage' or route.startswith('manage/'):status,data,cookie=m.dispatch('/api/'+route,method,p,token)
    elif route=='commerce' or route.startswith('commerce/'):
        if route in ('commerce/payment/verify','commerce/payment/retry') or p.get('method')=='razorpay-test':raise a.Problem(403,'Payment provider disabled.')
        status,data,cookie=commerce.dispatch('/api/'+route,method,p,token)
    elif route=='intelligence' or route.startswith('intelligence/'):status,data,cookie=intelligence.dispatch('/api/'+route,method,p,token)
    elif route.startswith('invoice/') and method=='GET':return Response(commerce.invoice(token,route.split('/')[-1]),media_type='application/pdf',headers={'Cache-Control':'no-store','Content-Disposition':'attachment; filename=QWIQ-demo-receipt.pdf'})
    elif re.fullmatch('media/[a-f0-9]{32}',route) and method=='GET':
        with a.connect() as c:row=c.execute('SELECT mime,bytes FROM media WHERE id=?',(route.split('/')[-1],)).fetchone()
        if not row:raise a.Problem(404,'Not found')
        return Response(bytes(row['bytes']),media_type=row['mime'],headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
    else:raise a.Problem(404,'Not found.')
    return result(data,status,cookie)


def google_api(route,p,binding,token,ip,ua):
    import google_login
    if not configured() or not google_login.client():
        if route=='google/start':return result({'enabled':False})
        raise a.Problem(503,'Google sign-in is unavailable.')
    db_ready()
    if not limit(ip,route,20,300):raise a.Problem(429,'Please wait before trying again.')
    if route=='google/start':
        data,cookie=google_login.start()
        return result(data,cookie=cookie)
    data,cookie=google_login.finish(p,binding,token,ip,ua)
    response=result(data,cookie=cookie)
    response.delete_cookie('__Host-qwiq_google',secure=True,httponly=True,samesite='strict')
    return response
