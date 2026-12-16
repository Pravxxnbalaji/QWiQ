"""Loopback demo accounts. SQLite, hashed passwords, cookie sessions, validated state."""
import sqlite3, pathlib, os, json, hashlib, hmac, secrets, time, re, datetime, threading
ROOT=pathlib.Path(__file__).resolve().parent / "public"
DB=pathlib.Path(os.environ.get('QWIQ_DB', str(ROOT.parent/'data'/'qwiq.sqlite3')))
CAT=json.loads((ROOT/'catalog.js').read_text(encoding='utf-8').split('window.QWIQ_CATALOG=',1)[1].split(';\nwindow.QWIQ_BRANDS=',1)[0]); PRODUCTS={p['id']:p for p in CAT}
TTL=24*3600
class Problem(Exception):
    def __init__(self,status,message): self.status=status; self.message=message

class ClosingConnection(sqlite3.Connection):
    def __exit__(self, exc_type, exc_value, traceback):
        try:
            return super().__exit__(exc_type, exc_value, traceback)
        finally:
            self.close()

def connect():
    if os.environ.get("QWIQ_DATABASE_URL"):
        from cloud_db import connect as pgconnect
        return pgconnect()
    if os.environ.get("VERCEL") or os.environ.get("QWIQ_CLOUD_MODE")=="1":
        raise Problem(503,"Cloud database is not configured.")
    DB.parent.mkdir(parents=True,exist_ok=True)
    c=sqlite3.connect(DB,timeout=10,factory=ClosingConnection); c.row_factory=sqlite3.Row;c.execute('PRAGMA foreign_keys=ON');return c

def init():
    with connect() as c:
        c.executescript('''CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT NOT NULL UNIQUE,name TEXT NOT NULL,salt TEXT NOT NULL,password_hash TEXT NOT NULL,state TEXT NOT NULL,rev INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires INTEGER NOT NULL);''')

    import management_db
    management_db.init()
    import commerce
    commerce.init()
    import intelligence
    intelligence.init()
    import security
    with connect() as c:
        security.init(c)
        import password_policy, agent
        password_policy.init(c); agent.init(c)
        now=int(time.time());c.execute("DELETE FROM sessions WHERE expires<=?",(now,))

def empty(name): return {'cart':{},'wishlist':[],'reviews':{},'orders':[],'profile':{'name':name}}
def digest(s): return hashlib.sha256(s.encode()).hexdigest()
def pw_hash(p,s): return hashlib.pbkdf2_hmac('sha256',p.encode(),bytes.fromhex(s),600000).hex()
def session(c,token):
    if not token or len(token)>128:return None
    return c.execute('SELECT users.* FROM sessions JOIN users ON users.id=sessions.user_id WHERE token_hash=? AND expires>? AND users.suspended=0 AND ((users.email_verified=1 AND users.auth_v13_verified=1) OR users.verification_method=?)',(digest(token),int(time.time()),'customer_password')).fetchone()
def view(u,c):
    import management_db as m
    state=json.loads(u['state'])
    for o in state['orders']:
        row=c.execute('SELECT status FROM order_status WHERE order_id=?',(o['id'],)).fetchone();o['status']=row['status'] if row else 'Placed'
    return {'user':{'email':u['email'],'name':u['name'],'role':m.role(c,u),'email_verified':bool(u['email_verified']),'verification_method':u['verification_method']},'state':state,'revision':u['rev']}
def textval(v,limit):return v.strip()[:limit] if isinstance(v,str) else ''
def require(u):
    if u is None:raise Problem(401,'Please sign in.')
    return u

def clean_state(v,old,products):
    if not isinstance(v,dict):raise Problem(400,'Invalid shopping data.')
    cart=v.get('cart',{});wish=v.get('wishlist',[]);reviews=v.get('reviews',{});profile=v.get('profile',{})
    if not isinstance(cart,dict) or not isinstance(wish,list) or not isinstance(reviews,dict) or not isinstance(profile,dict):raise Problem(400,'Invalid shopping data.')
    out={'cart':{k:q for k,q in cart.items() if k in products and type(q) is int and 1<=q<=99},'wishlist':list(dict.fromkeys(k for k in wish if isinstance(k,str) and k in products)), 'reviews':{},'orders':old['orders'],'profile':{'name':textval(profile.get('name'),60) or old['profile']['name']}}
    for k,rr in reviews.items():
        if k in products and isinstance(rr,list):out['reviews'][k]=[{'stars':r['stars'],'text':textval(r.get('text'),500)} for r in rr[-20:] if isinstance(r,dict) and type(r.get('stars')) is int and 1<=r['stars']<=5 and textval(r.get('text'),500)]
    return out

attempts={}; lock=threading.Lock()
def throttle(ip):
    with lock:
        now=time.monotonic(); a=[x for x in attempts.get(ip,[]) if now-x<60]
        if len(a)>=10:raise Problem(429,'Too many sign-in attempts. Try again in a minute.')
        attempts[ip]=a+[now]
        if len(attempts)>2048:attempts.pop(next(iter(attempts)))

def dispatch(path,method,p,token,ip):
    with connect() as c:
        u=session(c,token)
        if method=='GET' and path=='/api/account':
            if not u:return 200,{'user':None},None
            payload=view(u,c);cookie=None
            if payload['user']['role']=='customer' and re.fullmatch(r'[a-zA-Z0-9_-]{32,128}',token):
                ttl=365*86400
                c.execute('UPDATE sessions SET expires=? WHERE token_hash=?',(int(time.time())+ttl,digest(token)))
                cookie=f'qwiq_session={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age={ttl}'
            return 200,payload,cookie
        if method!='POST':raise Problem(404,'Not found.')
        if path=='/api/logout':
            if token:c.execute('DELETE FROM sessions WHERE token_hash=?',(digest(token),))
            return 200,{'ok':True},'qwiq_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'
        if path not in ('/api/state','/api/checkout'):raise Problem(404,'Not found.')
        require(u);c.execute('BEGIN IMMEDIATE');u=require(session(c,token));import management_db as m;products=m.products(c);old=json.loads(u['state']);rev=p.get('revision')
        if type(rev) is not int or rev!=u['rev']:raise Problem(409,'Shopping data changed on another tab/device. Refresh and try again.')
        if path=='/api/state':new=clean_state(p.get('state'),old,products)
        else:
            new=old;cart=new['cart']
            if not cart:raise Problem(400,'Your bag is empty.')
            for k,q in cart.items():
                if k not in products or products[k]['stock']<q:raise Problem(409,'Insufficient demo stock. Update your bag and try again.')
            for k,q in cart.items():c.execute('UPDATE listings SET stock=stock-? WHERE id=?',(q,k))
            subtotal=sum(products[k]['price']*q for k,q in cart.items()); discount=(subtotal+5)//10 if p.get('promo') is True else 0
            order={'status':'Placed','id':'QW-DEMO-'+secrets.token_hex(6).upper(),'date':datetime.date.today().isoformat(),'items':sum(cart.values()),'total':subtotal-discount,'lines':[{'id':k,'quantity':q,'price':products[k]['price']} for k,q in cart.items()]};new['orders']=[order]+old['orders'][:99];new['cart']={}
        c.execute('UPDATE users SET name=?,state=?,rev=rev+1 WHERE id=?',(new['profile']['name'],json.dumps(new,ensure_ascii=False),u['id']));u=c.execute('SELECT * FROM users WHERE id=?',(u['id'],)).fetchone();return 200,view(u,c),None
