"""Local QWIQ management API. All authorization is server-side."""
import base64, binascii, json, re, secrets, time
import account_db as a
import security
from pathlib import Path
BASE=a.CAT
BRANDS=json.loads((a.ROOT/'catalog.js').read_text(encoding='utf-8').split('window.QWIQ_BRANDS=',1)[1].rstrip(';\n'))
CATEGORIES={p['category']:p['department'] for p in BASE}
STATUS=('Placed','Processing','Completed','Cancelled','Dispatched','Delivered','Return requested','Returned','Awaiting test payment')

VISUAL_PREVIEWS = {k: 'assets/preview-'+k+'.webp' for k in ('shoe-nike','shoe-adidas','audio-sony','audio-jbl')}
PHOTO_IDS = ('shoe-nike','shoe-adidas','audio-jbl')

def migrate_images(c):
    for pid,preview in VISUAL_PREVIEWS.items():
        row=c.execute('SELECT owner,data FROM listings WHERE id=?',(pid,)).fetchone()
        if not row or row['owner'] is not None: continue
        d=json.loads(row['data']); base=a.PRODUCTS[pid]
        if (d.get('brand'),d.get('category')) != (base['brand'],base['category']): continue
        imgs=d.get('images',[]); original='assets/'+pid+'-1.svg'; photo='assets/real-'+pid+'.jpg'
        if not imgs or imgs[0] not in (original,preview,photo): continue
        target=photo if pid in PHOTO_IDS and (a.ROOT/photo).is_file() else preview if (a.ROOT/preview).is_file() else original
        if target in imgs[1:]: continue
        changed=imgs[0]!=target
        imgs[0]=target
        if 'Explore four original concept views, compare prices and save your favourites.' in d.get('description',''):
            d['description']=base['description'];changed=True
        if not changed: continue
        c.execute('UPDATE listings SET data=? WHERE id=?',(json.dumps(d,ensure_ascii=False),pid))

def migrate_licensed_photos(c):
    for base in BASE:
        old_images=base.get('photo_previous_images');new_images=base.get('images',[])
        if not old_images or not new_images or not (a.ROOT/new_images[0]).is_file():continue
        row=c.execute('SELECT owner,data FROM listings WHERE id=?',(base['id'],)).fetchone()
        if not row or row['owner'] is not None:continue
        d=json.loads(row['data'])
        if d.get('images')!=old_images or d.get('name')!=base.get('name'):continue
        d['images']=new_images;d['description']=base['description'];c.execute('UPDATE listings SET data=? WHERE id=?',(json.dumps(d,ensure_ascii=False),base['id']))

def init():
    with a.connect() as c:
        c.executescript('''CREATE TABLE IF NOT EXISTS staff(user_id INTEGER PRIMARY KEY REFERENCES users(id), role TEXT NOT NULL CHECK(role IN ('admin','seller')));
        CREATE TABLE IF NOT EXISTS listings(id TEXT PRIMARY KEY, owner INTEGER REFERENCES users(id), data TEXT NOT NULL, stock INTEGER NOT NULL CHECK(stock>=0));
        CREATE TABLE IF NOT EXISTS brand_cards(name TEXT PRIMARY KEY, image TEXT NOT NULL, category TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS media(id TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id), mime TEXT NOT NULL, bytes BLOB NOT NULL);
        CREATE TABLE IF NOT EXISTS campaigns(id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS order_status(order_id TEXT PRIMARY KEY, status TEXT NOT NULL);''')
        c.executemany('INSERT OR IGNORE INTO listings VALUES(?,NULL,?,99)',[(p['id'],json.dumps(p,ensure_ascii=False)) for p in BASE]);c.executemany('INSERT OR IGNORE INTO brand_cards VALUES(?,?,?)',[(b['name'],b['image'],b['category']) for b in BRANDS])

        migrate_images(c)
        migrate_licensed_photos(c)

def role(c,u):
    if not u or u['verification_method']=='customer_password':return 'customer'
    r=c.execute('SELECT role FROM staff WHERE user_id=?',(u['id'],)).fetchone();return r['role'] if r else 'customer'
def require_staff(c,u,admin=False):
    a.require(u);r=role(c,u)
    if r not in ('seller','admin') or admin and r!='admin':raise a.Problem(403,'Staff access required.')
    return r

def products(c):return {r['id']:{**json.loads(r['data']),'stock':r['stock']} for r in c.execute('SELECT * FROM listings ORDER BY rowid')}
def brands(c):return [dict(r) for r in c.execute('SELECT * FROM brand_cards ORDER BY rowid')]
def campaign(c):
    r=c.execute('SELECT data FROM campaigns WHERE id=1').fetchone();return json.loads(r['data']) if r else None

def public_catalog():
    with a.connect() as c:return list(products(c).values()),brands(c),campaign(c)

def plain(v,limit,required=True):
    if not isinstance(v,str):raise a.Problem(400,'Invalid text.')
    v=v.strip()
    if (required and not v) or len(v)>limit or any(ch in v for ch in '<>&"\'`\\') or any(ord(ch)<32 for ch in v):raise a.Problem(400,'Use plain text without markup, quotes or control characters.')
    return v

def number(v,lo,hi):
    if type(v) is not int or not lo<=v<=hi:raise a.Problem(400,f'Enter a whole number from {lo} to {hi}.')
    return v

def image_path(c,u,r,v):
    if not isinstance(v,str):raise a.Problem(400,'Invalid image.')
    if re.fullmatch(r'assets/[a-z0-9-]+\.(?:svg|webp|jpg|jpeg|png)',v) and (a.ROOT/v).is_file():return v
    if re.fullmatch(r'/media/[a-f0-9]{32}',v):
        m=c.execute('SELECT owner FROM media WHERE id=?',(v.split('/')[-1],)).fetchone()
        if m and (r=='admin' or m['owner']==u['id']):return v
    raise a.Problem(400,'Choose an existing catalogue asset or an authorized uploaded image.')

def save_product(c,u,r,p):
    pid=p.get('id','');old=None
    if pid:
        if not isinstance(pid,str):raise a.Problem(400,'Invalid listing.')
        old=c.execute('SELECT * FROM listings WHERE id=?',(pid,)).fetchone()
        if not old:raise a.Problem(404,'Listing not found.')
        if r!='admin' and old['owner']!=u['id']:raise a.Problem(403,'You can edit only your own listings.')
    else:pid='item-'+secrets.token_hex(8)
    cat=plain(p.get('category'),60);brand=plain(p.get('brand'),80)
    if cat not in CATEGORIES:raise a.Problem(400,'Choose an existing category.')
    if not c.execute('SELECT 1 FROM brand_cards WHERE name=?',(brand,)).fetchone():raise a.Problem(400,'Add the brand in Brand management first.')
    price=number(p.get('price'),1,10000000);mrp=number(p.get('mrp'),price,10000000);stock=number(p.get('stock'),0,1000000)
    images=p.get('images');
    if not isinstance(images,list) or not 1<=len(images)<=6:raise a.Problem(400,'Provide 1–6 distinct images.')
    approved=a.PRODUCTS.get(pid,{}).get('images',[]) if old and pid.startswith(('v18-','v24-')) else []
    images=[x if x in approved and x.startswith('https://') else image_path(c,u,r,x) for x in images]
    if len(set(images))!=len(images):raise a.Problem(400,'Use distinct image paths.')
    prev=json.loads(old['data']) if old else {}
    data={'id':pid,'category':cat,'department':CATEGORIES[cat],'brand':brand,'name':plain(p.get('name'),120),'description':plain(p.get('description',''),600,False),'price':price,'mrp':mrp,'images':images,'rating':prev.get('rating',0),'reviews':prev.get('reviews',0),'color':prev.get('color','#df1735'),'specifications':prev.get('specifications',''),'sku':prev.get('sku',pid.upper())}
    c.execute('INSERT INTO listings VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,stock=excluded.stock',(pid,old['owner'] if old else u['id'],json.dumps(data,ensure_ascii=False),stock));return {'id':pid}

def dashboard(c,u,r):
    allp=products(c);owned={x['id'] for x in c.execute('SELECT id FROM listings WHERE owner=?',(u['id'],))};visible=set(allp) if r=='admin' else owned
    orders=[];customers=[]
    for customer in c.execute('SELECT id,name,email,state,verification_method FROM users ORDER BY id'):
        state=json.loads(customer['state']);
        if r=='admin':customers.append({'id':customer['id'],'name':customer['name'],'email':customer['email'],'role':role(c,customer),'orderCount':len(state.get('orders',[]))})
        for order in state.get('orders',[]):
            lines=[x for x in order.get('lines',[]) if x['id'] in visible]
            if r!='admin' and not lines:continue
            status=c.execute('SELECT status FROM order_status WHERE order_id=?',(order['id'],)).fetchone()
            row={'id':order['id'],'date':order['date'],'status':status['status'] if status else 'Placed','lines':lines,'total':order['total'] if r=='admin' else sum(x['price']*x['quantity'] for x in lines)}
            if r=='admin':row['customer']=customer['email']
            orders.append(row)
    orders.sort(key=lambda x:(x['date'],x['id']),reverse=True)
    return {'role':r,'name':u['name'],'tickets':[dict(x) for x in c.execute('SELECT id,user_id,subject,status,created FROM support_tickets ORDER BY created DESC LIMIT 200')] if r=='admin' else [],'ai_metrics':[dict(x) for x in c.execute('SELECT tool,count(*) AS count FROM ai_tool_executions GROUP BY tool ORDER BY count DESC')] if r=='admin' else [],'audit':[dict(x) for x in c.execute('SELECT id,at,actor,action,target FROM audit_log ORDER BY id DESC LIMIT 100')] if r=='admin' else [],'products':[allp[k] for k in allp if k in visible],'brands':brands(c),'categories':list(CATEGORIES),'campaign':campaign(c),'customers':customers,'orders':orders,'coupons':[dict(x) for x in c.execute('SELECT * FROM coupons')] if r=='admin' else [],'metrics':{'products':len(visible),'stock':sum(allp[k]['stock'] for k in visible),'orders':len(orders),'value':sum(o['total'] for o in orders if o['status'] not in ('Cancelled','Returned','Awaiting test payment')),'customers':len(customers)}}

def dispatch(path,method,p,token):
    with a.connect() as c:
        if method=='POST':c.execute('BEGIN IMMEDIATE')
        u=a.session(c,token);r=require_staff(c,u)
        if method=='GET' and path=='/api/manage':return 200,dashboard(c,u,r),None
        if method!='POST':raise a.Problem(404,'Not found.')
        if path=='/api/manage/product':result=save_product(c,u,r,p)
        elif path=='/api/manage/upload':
            try:raw=base64.b64decode(p.get('data',''),validate=True)
            except (ValueError,TypeError,binascii.Error):raise a.Problem(400,'Invalid image data.')
            if not 12<=len(raw)<=2*1024*1024:raise a.Problem(400,'Images must be at most 2 MB.')
            mime='image/png' if raw.startswith(b'\x89PNG\r\n\x1a\n') else 'image/jpeg' if raw.startswith(b'\xff\xd8\xff') else 'image/webp' if raw[:4]==b'RIFF' and raw[8:12]==b'WEBP' else None
            if not mime:raise a.Problem(400,'Use PNG, JPEG or WebP. SVG uploads are not accepted.')
            if c.execute('SELECT count(*) FROM media WHERE owner=?',(u['id'],)).fetchone()[0]>=100:raise a.Problem(400,'Local demo upload limit reached (100 images per account).')
            mid=secrets.token_hex(16);c.execute('INSERT INTO media VALUES(?,?,?,?)',(mid,u['id'],mime,raw));result={'path':'/media/'+mid}
        else:
            require_staff(c,u,True)
            if path=='/api/manage/brand':
                name=plain(p.get('name'),80);cat=plain(p.get('category'),60)
                if cat not in CATEGORIES:raise a.Problem(400,'Invalid category.')
                image=image_path(c,u,r,p.get('image'));c.execute('INSERT INTO brand_cards VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET image=excluded.image,category=excluded.category',(name,image,cat));result={'ok':True}
            elif path=='/api/manage/campaign':
                brand=plain(p.get('brand'),80)
                if not c.execute('SELECT 1 FROM brand_cards WHERE name=?',(brand,)).fetchone():raise a.Problem(400,'Unknown brand.')
                if type(p.get('active')) is not bool:raise a.Problem(400,'Invalid campaign status.')
                data={'title':plain(p.get('title'),100),'subtitle':plain(p.get('subtitle'),180),'brand':brand,'end':number(p.get('end'),0,4102444800),'active':p['active']};c.execute('INSERT INTO campaigns VALUES(1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data',(json.dumps(data),));result={'ok':True}
            elif path=='/api/manage/role':
                uid=number(p.get('userId'),1,2**31-1);new=p.get('role')
                if uid==u['id'] or new not in ('customer','seller') or not c.execute('SELECT 1 FROM users WHERE id=?',(uid,)).fetchone():raise a.Problem(400,'Invalid role change.')
                if c.execute('SELECT 1 FROM staff WHERE user_id=? AND role=?',(uid,'admin')).fetchone():raise a.Problem(403,'Administrator roles are managed via the trusted database console.')
                if new=='customer':c.execute('DELETE FROM staff WHERE user_id=?',(uid,))
                else:c.execute('INSERT INTO staff VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET role=excluded.role',(uid,new))
                result={'ok':True}
            elif path=='/api/manage/ticket':
                tid=p.get('id');status=p.get('status')
                if not isinstance(tid,str) or status not in ('Open','In progress','Resolved') or not c.execute('SELECT 1 FROM support_tickets WHERE id=?',(tid,)).fetchone():raise a.Problem(400,'Invalid ticket.')
                c.execute('UPDATE support_tickets SET status=? WHERE id=?',(status,tid));result={'id':tid}
            elif path=='/api/manage/coupon':
                import commerce
                result=commerce.coupon_admin(c,p)
            elif path=='/api/manage/order':
                oid=p.get('id');status=p.get('status')
                if status not in STATUS or not isinstance(oid,str) or not any(o['id']==oid for o in dashboard(c,u,r)['orders']):raise a.Problem(400,'Unknown order or status.')
                import commerce
                if not commerce.admin_status(c,oid,status):c.execute('INSERT INTO order_status VALUES(?,?) ON CONFLICT(order_id) DO UPDATE SET status=excluded.status',(oid,status))
                result={'ok':True}
            else:raise a.Problem(404,'Not found.')
        target=result.get('id') or p.get('id') or p.get('userId') or p.get('code') or result.get('path') or p.get('name') or p.get('brand') or ''
        security.audit(c,u['id'],path.rsplit('/',1)[-1],target)
        return 200,result,None
