"""Google Identity Services. No credentials in URLs, logs or browser storage."""
import json, os, re, secrets, time
import jwt, ssl, certifi
import account_db as a
import management_db as m
import real_auth as auth

def client():
    value = os.getenv('GOOGLE_CLIENT_ID','').strip()
    return value if re.fullmatch(r'[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com',value) and len(os.getenv('AUTH_SECRET',''))>=32 else ''

def start():
    nonce = secrets.token_urlsafe(32)
    binding = secrets.token_urlsafe(32)
    with a.connect() as c:
        c.execute('BEGIN IMMEDIATE')
        c.execute('CREATE TABLE IF NOT EXISTS google_challenges(id TEXT PRIMARY KEY, expires BIGINT NOT NULL)')
        c.execute('DELETE FROM google_challenges WHERE expires<=?',(int(time.time()),))
        c.execute('INSERT INTO google_challenges VALUES(?,?)',(auth.mac('AUTH_SECRET',binding+'|'+nonce),int(time.time())+300))
    return {'client_id':client(),'nonce':nonce}, '__Host-qwiq_google='+binding+'; Max-Age=300; Path=/; HttpOnly; SameSite=Strict'

def signing_key(token):
    return keys(int(time.time())//600)[jwt.get_unverified_header(token)['kid']]

from functools import lru_cache
@lru_cache(maxsize=1)
def keys(period):
    import urllib.request
    with urllib.request.urlopen('https://www.googleapis.com/oauth2/v3/certs',timeout=6,context=ssl.create_default_context(cafile=certifi.where())) as response:
        data=json.loads(response.read(65536))
    return {k['kid']:jwt.algorithms.RSAAlgorithm.from_jwk(json.dumps(k)) for k in data['keys'] if k.get('alg')=='RS256' and k.get('use')=='sig'}

def denied():
    raise a.Problem(403,'Google sign-in could not be verified. Use email sign-in or reopen Account.')

def finish(p,binding,session,ip,ua):
    token=p.get('credential')
    if not client() or not isinstance(token,str) or not 100<len(token)<8192 or not re.fullmatch('[A-Za-z0-9_-]{43}',binding or ''):
        denied()
    try:
        claims=jwt.decode(token,signing_key(token),algorithms=['RS256'],audience=client(),
                          options={'require':['iat','exp','sub','iss','aud','email','nonce']})
    except OSError:
        raise a.Problem(503,'Google is temporarily unavailable. Please use email sign-in.') from None
    except (jwt.PyJWTError,KeyError,TypeError,ValueError,OverflowError):
        denied()
    if claims['iss'] not in ('accounts.google.com','https://accounts.google.com') or claims['aud']!=client() or claims.get('azp',client())!=client():
        denied()
    if claims.get('email_verified') is not True or not isinstance(claims['sub'],str) or not 1<=len(claims['sub'])<=255:
        denied()
    if not isinstance(claims['nonce'],str) or not re.fullmatch('[A-Za-z0-9_-]{43}',claims['nonce']):
        denied()
    email=auth.address(claims['email'])
    # Resend recipient restrictions apply only to mail delivery.
    pilot=os.getenv('GOOGLE_PILOT_EMAIL','').strip().lower()
    if pilot and email!=pilot:
        raise a.Problem(403,'Google sign-in is restricted to the configured test account.')
    if not email.endswith('@gmail.com') and not claims.get('hd'):
        raise a.Problem(403,'Use email verification for this address.')
    challenge=auth.mac('AUTH_SECRET',binding+'|'+claims['nonce'])
    subject=a.digest('google:'+claims['sub'])
    with a.connect() as c:
        c.execute('BEGIN IMMEDIATE')
        c.execute('CREATE TABLE IF NOT EXISTS google_identities(subject TEXT PRIMARY KEY, user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE)')
        if c.execute('DELETE FROM google_challenges WHERE id=? AND expires>?',(challenge,int(time.time()))).rowcount!=1:
            denied()
        identity=c.execute('SELECT user_id FROM google_identities WHERE subject=?',(subject,)).fetchone()
        u=c.execute('SELECT * FROM users WHERE email=?',(email,)).fetchone()
        if p.get('link') is True:
            owner=a.session(c,session)
            if not owner or not u or u['id']!=owner['id']:
                denied()
        if identity and (not u or identity['user_id']!=u['id']):
            denied()
        # Only the configured Gmail owner can use verified Google authentication for Studio.
        owner=email==auth.owner_address() and email.endswith('@gmail.com')
        if p.get('newPassword') and not owner:denied()
        if u:
            if u['suspended'] or (m.role(c,u)!='customer' and not owner):
                denied()
            if not identity and not owner:
                # Require existing session to link an existing customer.
                current=a.session(c,session) if session else None
                if p.get('link') is not True or not current or current['id']!=u['id']:
                    raise a.Problem(403,'Sign in by email first, then choose Link Google in Account.')
            if not u['auth_v13_verified'] or not u['email_verified']:
                if p.get('link') is not True or email==auth.owner_address():denied()
                c.execute("UPDATE users SET email_verified=1,auth_v13_verified=1,verification_method='google' WHERE id=?",(u['id'],))
                u=c.execute('SELECT * FROM users WHERE id=?',(u['id'],)).fetchone()
        else:
            name=email.split('@')[0][:60]
            salt=secrets.token_hex(16)
            cur=c.execute('INSERT INTO users(email,name,salt,password_hash,state,email_verified,verification_method,auth_v13_verified) VALUES(?,?,?,?,?,?,?,?)',(email,name,salt,a.pw_hash(secrets.token_urlsafe(48),salt),json.dumps(a.empty(name)),1,'google',1))
            u=c.execute('SELECT * FROM users WHERE id=?',(cur.lastrowid,)).fetchone()
        if not identity:
            if c.execute('SELECT 1 FROM google_identities WHERE user_id=?',(u['id'],)).fetchone():
                denied()
            c.execute('INSERT INTO google_identities VALUES(?,?)',(subject,u['id']))
        if owner and p.get('newPassword'):
            import password_policy
            if not password_policy.valid_password(p['newPassword']):raise a.Problem(400,password_policy.RULE)
            salt=secrets.token_hex(16)
            c.execute('UPDATE users SET salt=?,password_hash=? WHERE id=?',(salt,a.pw_hash(p['newPassword'],salt),u['id']))
            c.execute('DELETE FROM sessions WHERE user_id=?',(u['id'],))
            auth.event(c,'owner_password_set',email,ip,u['id'])
        return auth.create_session(c,u,{},session,ip,ua)
