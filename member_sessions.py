import account_db as a
import time,secrets,hmac,hashlib,re
def init(c):
    c.executescript('''CREATE TABLE IF NOT EXISTS member_preferences(user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,data TEXT NOT NULL);''')

def devices(p,token,method):
    with a.connect() as c:
        u=a.require(a.session(c,token));current=a.digest(token);now=int(time.time())
        rows=list(c.execute('SELECT token_hash,expires FROM sessions WHERE user_id=? AND expires>?',(u['id'],now)))
        if method=='POST':
            ident=p.get('id');matches=[r for r in rows if a.digest(r['token_hash'])==ident and r['token_hash']!=current]
            if len(matches)!=1:raise a.Problem(404,'Other session not found.')
            c.execute('DELETE FROM sessions WHERE token_hash=? AND user_id=?',(matches[0]['token_hash'],u['id']));rows=[r for r in rows if r['token_hash']!=matches[0]['token_hash']]
        return {'sessions':[{'id':a.digest(r['token_hash']),'current':r['token_hash']==current,'expires':r['expires']} for r in rows]}

def preferences(p,token,method):
    import json
    default={'language':'en','personalize':True,'notifications':False,'recent':[]}
    with a.connect() as c:
        u=a.require(a.session(c,token));uid=u['id']
        row=c.execute('SELECT data FROM member_preferences WHERE user_id=?',(uid,)).fetchone();state={**default,**(json.loads(row['data']) if row else {})}
        if method=='POST':
            if set(p)-set(default):raise a.Problem(400,'Unknown preference.')
            for k in ('personalize','notifications'):
                if k in p and type(p[k]) is not bool:raise a.Problem(400,'Invalid preference.')
            if 'language' in p and p['language'] not in ('en','hi','te'):raise a.Problem(400,'Unsupported language.')
            if 'recent' in p:
                if not isinstance(p['recent'],list) or len(p['recent'])>30 or any(not isinstance(x,str) or len(x)>100 for x in p['recent']):raise a.Problem(400,'Invalid history.')
                import management_db as m
                products=m.products(c);p['recent']=list(dict.fromkeys(x for x in p['recent'] if x in products))
            state.update(p)
            if not state['personalize']:state['recent']=[]
            c.execute('INSERT INTO member_preferences VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data',(uid,json.dumps(state)))
        return state
