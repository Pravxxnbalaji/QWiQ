"""Opt-in account shopping preferences and in-app price watches (local demo)."""
import json
import account_db as a
import management_db as m

def init():
    with a.connect() as c:
        c.execute('CREATE TABLE IF NOT EXISTS intelligence_preferences(user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, data TEXT NOT NULL)')

def defaults():
    return {'enabled':False,'categories':[],'budget':0,'alerts':{}}

def clean(p,products):
    if not isinstance(p,dict):raise a.Problem(400,'Invalid preferences.')
    enabled=p.get('enabled'); cats=p.get('categories'); budget=p.get('budget'); alerts=p.get('alerts')
    if type(enabled) is not bool or not isinstance(cats,list) or len(cats)>20 or type(budget) is not int or not 0<=budget<=10000000 or not isinstance(alerts,dict) or len(alerts)>100:raise a.Problem(400,'Invalid preferences.')
    known={x['category'] for x in products.values()}
    if any(not isinstance(k,str) or k not in known for k in cats):raise a.Problem(400,'Unknown category.')
    if any(k not in products or type(v) is not int or not 1<=v<=10000000 for k,v in alerts.items()):raise a.Problem(400,'Invalid price target.')
    return {'enabled':enabled,'categories':list(dict.fromkeys(cats)) if enabled else [],'budget':budget if enabled else 0,'alerts':alerts}

def dispatch(path,method,p,token):
    with a.connect() as c:
        u=a.require(a.session(c,token)); uid=u['id']; products=m.products(c)
        if method=='GET' and path=='/api/intelligence':
            row=c.execute('SELECT data FROM intelligence_preferences WHERE user_id=?',(uid,)).fetchone()
            result=json.loads(row['data']) if row else defaults()
        elif method=='POST' and path=='/api/intelligence/preferences':
            result=clean(p,products);c.execute('INSERT INTO intelligence_preferences VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data',(uid,json.dumps(result)))
        elif method=='POST' and path=='/api/intelligence/clear':
            c.execute('DELETE FROM intelligence_preferences WHERE user_id=?',(uid,));result=defaults()
        else:raise a.Problem(404,'Not found.')
        return 200,result,None
