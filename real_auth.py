"""Password authentication, persistent limits, audit, sessions. No production mocks."""
import os,re,time,secrets,hmac,hashlib,json
import account_db as a
import management_db as m
import password_policy
REMEMBER=30*86400
def secret(name):
    v=os.getenv(name,'')
    if len(v)<32:raise a.Problem(503,'Authentication secrets are not configured.')
    return v.encode()
def mac(key,value):return hmac.new(secret(key),value.encode(),hashlib.sha256).hexdigest()
def address(value):
    if not isinstance(value,str):raise a.Problem(400,'Enter a valid email address.')
    value=value.strip().lower()
    if len(value)>254 or not re.fullmatch(r"[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+",value) or value.split('@')[0].startswith('.') or value.split('@')[0].endswith('.') or '..' in value:raise a.Problem(400,'Enter a valid email address.')
    return value

def init(c):
    c.execute('BEGIN IMMEDIATE')
    cols={r[1] for r in c.execute('PRAGMA table_info(users)')}
    if 'suspended' not in cols:c.execute('ALTER TABLE users ADD COLUMN suspended INTEGER NOT NULL DEFAULT 0')
    if 'auth_v13_verified' not in cols:c.execute('ALTER TABLE users ADD COLUMN auth_v13_verified INTEGER NOT NULL DEFAULT 0')
    c.executescript('''CREATE TABLE IF NOT EXISTS auth_v13_limits(key TEXT PRIMARY KEY,created INTEGER NOT NULL,hits INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS auth_v13_events(id TEXT PRIMARY KEY,user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,kind TEXT NOT NULL,created INTEGER NOT NULL,ip_key TEXT NOT NULL,email_key TEXT NOT NULL,detail TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS auth_v13_events_time ON auth_v13_events(created);
    CREATE TABLE IF NOT EXISTS auth_v13_devices(token_hash TEXT PRIMARY KEY REFERENCES sessions(token_hash) ON DELETE CASCADE,created INTEGER NOT NULL,label TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS auth_v13_schema(version INTEGER PRIMARY KEY);
    ''')
    c.execute('INSERT OR IGNORE INTO auth_v13_schema VALUES(13)')

def event(c,kind,email='',ip='',uid=None,detail=''):
    c.execute('INSERT INTO auth_v13_events VALUES(?,?,?,?,?,?,?)',(secrets.token_hex(16),uid,kind,int(time.time()),mac('AUTH_SECRET','ip:'+ip) if ip else '',mac('AUTH_SECRET','email:'+email) if email else '',detail))
def limit(c,kind,ident,maximum,seconds,now):
    key=mac('AUTH_SECRET',kind+':'+ident);r=c.execute('SELECT created,hits FROM auth_v13_limits WHERE key=?',(key,)).fetchone()
    start=r['created'] if r and now-r['created']<seconds else now
    count=r['hits']+1 if r and start==r['created'] else 1
    # Guard same-second new window and commit failures explicitly at caller.
    c.execute('INSERT INTO auth_v13_limits VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET created=excluded.created,hits=excluded.hits',(key,start,min(count,maximum+1)))
    return count<=maximum

def fail(c,status,message,kind,email,ip,uid=None):
    event(c,kind,email,ip,uid);c.commit();raise a.Problem(status,message)

def owner_address():
    explicit=os.getenv('QWIQ_BOOTSTRAP_ADMIN_EMAIL','').strip().lower()
    return explicit

def password_signup(p,token,ip,ua):
    email=address(p.get('email'));name=a.textval(p.get('name'),60);password=p.get('password')
    if not name or not password_policy.valid_password(password):raise a.Problem(400,password_policy.RULE)
    with a.connect() as c:
        c.execute('BEGIN IMMEDIATE')
        if not limit(c,'signup-ip',ip,10,3600,int(time.time())):fail(c,429,'Try later.','signup_limited',email,ip)
        if email in {os.getenv(key,'').strip().lower() for key in ('QWIQ_BOOTSTRAP_ADMIN_EMAIL','AUTH_PILOT_EMAIL')} or c.execute('SELECT id FROM users WHERE email=?',(email,)).fetchone():
            raise a.Problem(409,'Use your existing sign-in or contact support.')
        salt=secrets.token_hex(16)
        c.execute('INSERT INTO users(email,name,salt,password_hash,state,email_verified,verification_method,auth_v13_verified) VALUES(?,?,?,?,?,0,?,0)',(email,name,salt,a.pw_hash(password,salt),json.dumps(a.empty(name)),'customer_password'))
        u=c.execute('SELECT * FROM users WHERE email=?',(email,)).fetchone()
        return create_session(c,u,p,token,ip,ua)

def create_session(c,u,p,token,ip,ua):
    email=u['email']
    owner=owner_address()
    if owner and owner==email==u['email'] and u['email_verified'] and u['auth_v13_verified'] and not u['suspended']:
        c.execute('CREATE TABLE IF NOT EXISTS owner_enrollment (slot TEXT PRIMARY KEY, user_id INTEGER NOT NULL)')
        claimed=c.execute("INSERT INTO owner_enrollment(slot,user_id) VALUES('initial',?) ON CONFLICT(slot) DO NOTHING RETURNING user_id",(u['id'],)).fetchone()
        if claimed:
            c.execute('DELETE FROM sessions WHERE user_id=?',(u['id'],))
            c.execute("INSERT INTO staff(user_id,role) VALUES(?,'admin') ON CONFLICT(user_id) DO UPDATE SET role=excluded.role",(u['id'],))
            event(c,'owner_enrolled',email,ip,u['id'])
    now=int(time.time());email=u['email'];guest=p.get('guest')
    if isinstance(guest,dict):
        old=json.loads(u['state']);fresh=m.products(c);clean=a.clean_state({'cart':guest.get('cart',{}),'wishlist':guest.get('wishlist',[]),'profile':old['profile']},old,fresh)
        merged=json.loads(u['state'])
        for pid,qty in clean['cart'].items():
            qty=min(qty,fresh[pid]['stock']);current=merged['cart'].get(pid,0)
            if qty>current:merged['cart'][pid]=qty
        merged['wishlist']=list(dict.fromkeys(merged['wishlist']+clean['wishlist']))
        if merged!=old:
            c.execute('UPDATE users SET state=?,rev=rev+1 WHERE id=?',(json.dumps(merged,ensure_ascii=False),u['id']));u=c.execute('SELECT * FROM users WHERE id=?',(u['id'],)).fetchone()
    if token:c.execute('DELETE FROM sessions WHERE token_hash=?',(a.digest(token),))
    raw=secrets.token_urlsafe(32);ttl=365*86400 if m.role(c,u)=='customer' else (REMEMBER if p.get('remember') is True else a.TTL);hashed=a.digest(raw)
    c.execute('DELETE FROM sessions WHERE expires<=?',(now,));c.execute('INSERT INTO sessions VALUES(?,?,?)',(hashed,u['id'],now+ttl));label='Mobile browser' if re.search(r'Mobile|Android|iPhone',ua,re.I) else 'Desktop browser' if ua else 'Browser session'
    c.execute('INSERT INTO auth_v13_devices VALUES(?,?,?)',(hashed,now,label));event(c,'login_success',email,ip,u['id'],label)
    return a.view(u,c),f'qwiq_session={raw}; HttpOnly; SameSite=Strict; Path=/; Max-Age={ttl}'

def password_login(p,token,ip,ua):
    email=address(p.get('email'));password=p.get('password');now=int(time.time())
    if not isinstance(password,str) or not 1<=len(password)<=128:raise a.Problem(400,'Enter a valid email and password.')
    with a.connect() as c:
        c.execute('BEGIN IMMEDIATE')
        if not limit(c,'password-ip',ip,30,3600,now) or not limit(c,'password-email',email,10,3600,now):fail(c,429,'Too many sign-in attempts. Try again later.','password_limited',email,ip)
        u=c.execute('SELECT * FROM users WHERE email=?',(email,)).fetchone()
        actual=a.pw_hash(password,u['salt'] if u else '0'*32)
        if not u or (not (u['auth_v13_verified'] and u['email_verified']) and u['verification_method']!='customer_password') or u['suspended'] or not hmac.compare_digest(actual,u['password_hash']):fail(c,401,'Incorrect email or password.','password_failed',email,ip,u['id'] if u else None)
        return create_session(c,u,p,token,ip,ua)

def self_service(p,token,method):
    with a.connect() as c:
        c.execute('BEGIN IMMEDIATE');u=a.require(a.session(c,token));uid=u['id'];current=a.digest(token)
        if method=='POST':
            if p.get('action')!='logout_all':raise a.Problem(400,'Invalid session action.')
            c.execute('DELETE FROM sessions WHERE user_id=?',(uid,));event(c,'logout_all',uid=uid);return {'ok':True}
        rows=c.execute('SELECT s.token_hash,s.expires,d.created,d.label FROM sessions s LEFT JOIN auth_v13_devices d ON s.token_hash=d.token_hash WHERE s.user_id=? AND s.expires>?',(uid,int(time.time())))
        return {'sessions':[{'id':a.digest(r['token_hash']),'current':r['token_hash']==current,'expires':r['expires'],'created':r['created'],'label':r['label'] or 'Existing browser'} for r in rows], 'history':[dict(r) for r in c.execute('SELECT kind,created,detail FROM auth_v13_events WHERE user_id=? ORDER BY created DESC LIMIT 30',(uid,))]}

def admin(p,token,method):
    with a.connect() as c:
        c.execute('BEGIN IMMEDIATE');u=a.session(c,token);m.require_staff(c,u,admin=True)
        if method=='POST':
            uid=p.get('user_id');action=p.get('action')
            if type(uid) is not int or uid==u['id'] or action not in ('suspend','activate','revoke'):raise a.Problem(400,'Invalid account action.')
            target=c.execute('SELECT * FROM users WHERE id=?',(uid,)).fetchone()
            if not target:raise a.Problem(404,'Account not found.')
            if m.role(c,target)=='admin':raise a.Problem(403,'Administrator accounts must be managed by the database owner.')
            if action in ('suspend','activate'):c.execute('UPDATE users SET suspended=? WHERE id=?',(int(action=='suspend'),uid))
            if action in ('suspend','revoke'):c.execute('DELETE FROM sessions WHERE user_id=?',(uid,))
            event(c,'admin_'+action,uid=uid,detail='actor:'+str(u['id']));return {'ok':True}
        now=int(time.time());counts={r['kind']:r['n'] for r in c.execute('SELECT kind,count(*) AS n FROM auth_v13_events WHERE created>? GROUP BY kind',(now-86400,))}
        users=[dict(r) for r in c.execute('SELECT id,email,name,email_verified,auth_v13_verified,suspended FROM users ORDER BY id DESC LIMIT 200')]
        return {'counts':counts,'total':c.execute('SELECT count(*) FROM users').fetchone()[0],'verified':c.execute('SELECT count(*) FROM users WHERE auth_v13_verified=1 AND email_verified=1').fetchone()[0],'active':c.execute('SELECT count(DISTINCT user_id) FROM sessions WHERE expires>?',(now,)).fetchone()[0],'users':users,'events':[dict(r) for r in c.execute('SELECT kind,user_id,created,detail FROM auth_v13_events ORDER BY created DESC LIMIT 100')]}
