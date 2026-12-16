"""QWIQ v5: local commerce and optional Razorpay TEST mode. No live money."""
import account_db as a, management_db as m
import os, json, time, secrets, datetime, re, hmac, hashlib, base64, urllib.request, urllib.error, textwrap

STEPS=('Placed','Processing','Dispatched','Delivered')
STATUS=STEPS+('Completed','Cancelled','Return requested','Returned','Awaiting test payment')
def init():
    with a.connect() as c:
        c.executescript('''CREATE TABLE IF NOT EXISTS delivery_addresses(id TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),data TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS commerce_orders(id TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),data TEXT NOT NULL,provider_order TEXT UNIQUE,payment_id TEXT UNIQUE);
        CREATE TABLE IF NOT EXISTS commerce_events(id INTEGER PRIMARY KEY,order_id TEXT NOT NULL,status TEXT NOT NULL,at TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS coupons(code TEXT PRIMARY KEY,percent INTEGER NOT NULL,minimum INTEGER NOT NULL,expires INTEGER NOT NULL,max_uses INTEGER NOT NULL,used INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS payment_events(id TEXT PRIMARY KEY);''')
        c.execute('INSERT OR IGNORE INTO coupons VALUES(?,?,?,?,?,0)',('QWIQ10',10,0,4102444800,1000000))

def now():return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds')
def key():return os.getenv('RAZORPAY_KEY_ID','')
def secret():return os.getenv('RAZORPAY_KEY_SECRET','')
def configured():return key().startswith('rzp_test_') and bool(secret()) and not secret().startswith('your_')
def provider(path,body=None):
    if not configured():raise a.Problem(503,'Razorpay test credentials are not configured.')
    req=urllib.request.Request('https://api.razorpay.com/v1/'+path,data=json.dumps(body).encode() if body is not None else None,headers={'Authorization':'Basic '+base64.b64encode((key()+':'+secret()).encode()).decode(),'Content-Type':'application/json'})
    try:
        with urllib.request.urlopen(req,timeout=12) as response:return json.load(response)
    except (OSError,ValueError):raise a.Problem(502,'Test payment provider unavailable. No live payment is enabled.')
def event(c,oid,status):
    c.execute('INSERT INTO order_status VALUES(?,?) ON CONFLICT(order_id) DO UPDATE SET status=excluded.status',(oid,status));c.execute('INSERT INTO commerce_events(order_id,status,at) VALUES(?,?,?)',(oid,status,now()))
def order_status(c,oid):
    r=c.execute('SELECT status FROM order_status WHERE order_id=?',(oid,)).fetchone();return r['status'] if r else 'Placed'
def own(c,u,oid):
    if not isinstance(oid,str):raise a.Problem(400,'Invalid order.')
    r=c.execute('SELECT * FROM commerce_orders WHERE id=? AND user_id=?',(oid,u['id'])).fetchone()
    if not r:raise a.Problem(404,'Order not found.')
    return r,json.loads(r['data'])
def address(c,u,aid):
    r=c.execute('SELECT data FROM delivery_addresses WHERE id=? AND user_id=?',(aid,u['id'])).fetchone() if isinstance(aid,str) else None
    if not r:raise a.Problem(400,'Choose a saved sample address.')
    return json.loads(r['data'])
def quote(c,u,p):
    state=json.loads(u['state']);cart=state['cart'];products=m.products(c)
    if not cart:raise a.Problem(400,'Your bag is empty.')
    if any(k not in products or products[k]['stock']<q for k,q in cart.items()):raise a.Problem(409,'Insufficient demo stock. Update the bag.')
    lines=[{'id':k,'name':products[k]['name'],'brand':products[k]['brand'],'quantity':q,'price':products[k]['price']} for k,q in cart.items()];subtotal=sum(x['price']*x['quantity'] for x in lines)
    code=str(p.get('code','')).strip().upper();discount=0
    if code:
        r=c.execute('SELECT * FROM coupons WHERE code=?',(code,)).fetchone()
        if not r or r['expires']<=time.time() or r['used']>=r['max_uses'] or subtotal<r['minimum']:raise a.Problem(400,'Coupon expired, exhausted, invalid or minimum not met.')
        discount=(subtotal*r['percent']+50)//100
    shipping=p.get('shipping','Standard');fee=79 if shipping=='Express' else 0
    if shipping not in ('Standard','Express'):raise a.Problem(400,'Invalid delivery option.')
    return {'lines':lines,'subtotal':subtotal,'discount':discount,'shippingFee':fee,'total':subtotal-discount+fee,'coupon':code,'shipping':shipping}
def update_order(c,row,data):c.execute('UPDATE commerce_orders SET data=? WHERE id=?',(json.dumps(data,ensure_ascii=False),row['id']))
def release(c,row,data):
    if data.get('restocked'):return
    for l in data['lines']:c.execute('UPDATE listings SET stock=stock+? WHERE id=?',(l['quantity'],l['id']))
    if data.get('coupon'):c.execute('UPDATE coupons SET used=max(0,used-1) WHERE code=?',(data['coupon'],))
    data['restocked']=True;update_order(c,row,data)
def admin_status(c,oid,status):
    row=c.execute('SELECT * FROM commerce_orders WHERE id=?',(oid,)).fetchone()
    if not row:return False
    data=json.loads(row['data']);current=order_status(c,oid)
    if current==status:return True
    allowed={'Placed':('Processing','Cancelled'),'Processing':('Dispatched','Cancelled'),'Dispatched':('Delivered',),'Delivered':('Return requested',),'Return requested':('Returned','Delivered')}
    if status not in allowed.get(current,()):raise a.Problem(409,'That transition is not allowed for this order.')
    if status in ('Cancelled','Returned'):
        release(c,row,data);data['refund']='Simulated refund recorded' if data['method']!='razorpay-test' else 'Test provider refund not issued; reconcile in Razorpay test dashboard';update_order(c,row,data)
    event(c,oid,status);return True

def mark_paid(c,row,payment):
    data=json.loads(row['data']);pid=payment.get('id');
    if not isinstance(pid,str) or payment.get('order_id')!=row['provider_order'] or payment.get('amount')!=data['total']*100 or payment.get('currency')!='INR' or payment.get('status')!='captured':raise a.Problem(409,'Test payment is not captured or does not match this order.')
    if row['payment_id']==pid:return
    if row['payment_id'] or order_status(c,row['id'])!='Awaiting test payment':raise a.Problem(409,'Order already finalized.')
    if c.execute('SELECT 1 FROM commerce_orders WHERE payment_id=?',(pid,)).fetchone():raise a.Problem(409,'Payment already used.')
    c.execute('UPDATE commerce_orders SET payment_id=? WHERE id=?',(pid,row['id']));data['payment']='Test payment captured';update_order(c,row,data);event(c,row['id'],'Placed')

def webhook(raw,sig,eventid):
    s=os.getenv('RAZORPAY_WEBHOOK_SECRET','')
    if not configured() or not s or not hmac.compare_digest(hmac.new(s.encode(),raw,hashlib.sha256).hexdigest(),sig or ''):raise a.Problem(403,'Webhook signature rejected.')
    p=json.loads(raw)
    if p.get('event')!='payment.captured':return {'ok':True}
    payment=p.get('payload',{}).get('payment',{}).get('entity',{})
    with a.connect() as c:
        c.execute('BEGIN IMMEDIATE');eid=eventid or hashlib.sha256(raw).hexdigest()
        if c.execute('SELECT 1 FROM payment_events WHERE id=?',(eid,)).fetchone():return {'ok':True}
        row=c.execute('SELECT * FROM commerce_orders WHERE provider_order=?',(payment.get('order_id'),)).fetchone()
        if not row:raise a.Problem(404,'Unknown test order.')
        mark_paid(c,row,payment);c.execute('INSERT INTO payment_events VALUES(?)',(eid,));return {'ok':True}

DEMO_METHODS={'demo': 'Simulated payment', 'cod': 'Pay on delivery (demo)', 'upi': 'UPI (demo)', 'card': 'Credit or debit card (demo)', 'netbanking': 'Net banking (demo)', 'wallet': 'Wallet (demo)'}

def dispatch(path,method,p,token):
    with a.connect() as c:
        if method=='POST':c.execute('BEGIN IMMEDIATE')
        u=a.require(a.session(c,token));uid=u['id'];result=None
        if path=='/api/commerce' and method=='GET':
            addresses=[{'id':r['id'],**json.loads(r['data'])} for r in c.execute('SELECT * FROM delivery_addresses WHERE user_id=?',(uid,))];orders=[]
            for r in c.execute('SELECT * FROM commerce_orders WHERE user_id=? ORDER BY rowid DESC',(uid,)):
                orders.append({**json.loads(r['data']),'id':r['id'],'status':order_status(c,r['id']),'events':[dict(e) for e in c.execute('SELECT status,at FROM commerce_events WHERE order_id=? ORDER BY id',(r['id'],))], 'gateway':{'key':key(),'order_id':r['provider_order'],'amount':json.loads(r['data'])['total']*100} if configured() and r['provider_order'] and order_status(c,r['id'])=='Awaiting test payment' else None})
            result={'addresses':addresses,'orders':orders,'testGateway':configured()}
        elif method!='POST':raise a.Problem(404,'Not found.')
        elif path=='/api/commerce/address':
            fields={k:a.textval(p.get(k),n) for k,n in [('label',40),('name',60),('line',180),('city',60),('postal',12)]}
            if not all(fields.values()):raise a.Problem(400,'Complete all sample address fields.')
            fields.update({k:a.textval(p.get(k),80) for k in ('state','country')})
            if p.get('drop'):
                import tracking
                try:
                    lat,lon=map(float,p['drop'].split(','))
                except (ValueError,TypeError,AttributeError):
                    raise a.Problem(400,'Check the delivery coordinates.')
                fields['pin']=tracking.point(lat,lon,'Delivery entrance')
            if c.execute('SELECT count(*) FROM delivery_addresses WHERE user_id=?',(uid,)).fetchone()[0]>=10:raise a.Problem(400,'Maximum 10 sample addresses.')
            aid=secrets.token_hex(8)
            c.execute('INSERT INTO delivery_addresses VALUES(?,?,?)',(aid,uid,json.dumps(fields)));result={'ok':True,'addressId':aid}
        elif path=='/api/commerce/address/delete':
            c.execute('DELETE FROM delivery_addresses WHERE id=? AND user_id=?',(p.get('id'),uid));result={'ok':True}
        elif path=='/api/commerce/quote':result=quote(c,u,p)
        elif path=='/api/commerce/checkout':
            if type(p.get('revision')) is not int or p['revision']!=u['rev']:raise a.Problem(409,'Bag changed. Reload saved data.')
            addr=address(c,u,p.get('address'));data=quote(c,u,p);mode=p.get('method','demo')
            if 'expectedTotal' in p and p['expectedTotal']!=data['total']:raise a.Problem(409,'Total changed. Recalculate and confirm again.')
            if not isinstance(mode,str) or mode not in (*DEMO_METHODS,'razorpay-test'):raise a.Problem(400,'Invalid payment method.')
            oid='QW5-'+secrets.token_hex(8).upper();external=None
            if mode=='razorpay-test':
                if data['total']<1:raise a.Problem(400,'Test gateway requires a positive total.')
                external=provider('orders',{'amount':data['total']*100,'currency':'INR','receipt':oid});external=external.get('id')
                if not isinstance(external,str) or not external.startswith('order_'):raise a.Problem(502,'Invalid test gateway response.')
            drop=addr.pop('pin',None)
            gps=p.get('orderGPS')
            if gps is not None:
                import tracking
                if not isinstance(gps,dict) or gps.get('consent') is not True:
                    raise a.Problem(400,'Confirm GPS use first.')
                drop=tracking.point(gps.get('lat'),gps.get('lon'),'Confirmed delivery point')
            if not drop:raise a.Problem(400,'Select a delivery pin before placing the order.')
            variants=p.get('variants',{})
            if isinstance(variants,dict):
                for line in data['lines']:
                    selection=variants.get(line['id'])
                    if isinstance(selection,str) and selection in DEMO_OPTIONS:
                        line['variant']=selection
            data.update(address=addr,routeConsent=p.get('routeConsent')=='yes',method=mode,payment=DEMO_METHODS.get(mode,'Awaiting test payment'),date=now(),restocked=False,refund='None')
            for l in data['lines']:c.execute('UPDATE listings SET stock=stock-? WHERE id=?',(l['quantity'],l['id']))
            if data['coupon']:c.execute('UPDATE coupons SET used=used+1 WHERE code=?',(data['coupon'],))
            c.execute('INSERT INTO commerce_orders VALUES(?,?,?,?,NULL)',(oid,uid,json.dumps(data),external));status='Placed' if mode!='razorpay-test' else 'Awaiting test payment';event(c,oid,status)
            if drop:
                import tracking
                tracking.init(c)
                c.execute('INSERT INTO order_locations(order_id,kind,data) VALUES(?,?,?)',(oid,'destination',json.dumps(drop)))
            state=json.loads(u['state']);state['cart']={};state['orders']=[{'id':oid,'date':data['date'][:10],'items':sum(l['quantity'] for l in data['lines']),'total':data['total'],'lines':data['lines'],'status':status}]+state['orders'][:99];c.execute('UPDATE users SET state=?,rev=rev+1 WHERE id=?',(json.dumps(state),uid));result={'id':oid,'payment':data['payment'],'account':a.view(c.execute('SELECT * FROM users WHERE id=?',(uid,)).fetchone(),c),'gateway':{'key':key(),'order_id':external,'amount':data['total']*100} if external else None}
        elif path=='/api/commerce/verify':
            row,data=own(c,u,p.get('id'));pid=p.get('payment_id');sig=p.get('signature');external=row['provider_order']
            if not configured() or not external or not isinstance(pid,str) or not re.fullmatch(r'pay_[A-Za-z0-9]+',pid) or not isinstance(sig,str) or not hmac.compare_digest(hmac.new(secret().encode(),(external+'|'+pid).encode(),hashlib.sha256).hexdigest(),sig):raise a.Problem(400,'Test payment signature rejected.')
            mark_paid(c,row,provider('payments/'+pid));result={'ok':True}
        elif path=='/api/commerce/reconcile':
            row,data=own(c,u,p.get('id'))
            if not row['provider_order']:raise a.Problem(400,'Not a test gateway order.')
            payments=provider('orders/'+row['provider_order']+'/payments').get('items',[])
            found=next((x for x in payments if x.get('status')=='captured'),None)
            if not found:raise a.Problem(409,'No captured test payment yet.')
            mark_paid(c,row,found);result={'ok':True}
        elif path=='/api/commerce/cancel' or path=='/api/commerce/return':
            row,data=own(c,u,p.get('id'));status=order_status(c,row['id'])
            if path.endswith('/cancel'):
                if status not in ('Placed','Processing'):raise a.Problem(409,'This order cannot be cancelled now.')
                admin_status(c,row['id'],'Cancelled')
            else:
                if status!='Delivered':raise a.Problem(409,'Only delivered demo orders can be returned.')
                event(c,row['id'],'Return requested')
            result={'ok':True}
        else:raise a.Problem(404,'Not found.')
        return 200,result,None

def coupon_admin(c,p):
    code=str(p.get('code','')).upper().strip()
    if not re.fullmatch(r'[A-Z0-9_-]{3,24}',code):raise a.Problem(400,'Invalid coupon code.')
    vals=[m.number(p.get(k),lo,hi) for k,lo,hi in [('percent',1,90),('minimum',0,10000000),('expires',1,4102444800),('max_uses',1,1000000)]]
    c.execute('INSERT INTO coupons VALUES(?,?,?,?,?,0) ON CONFLICT(code) DO UPDATE SET percent=excluded.percent,minimum=excluded.minimum,expires=excluded.expires,max_uses=excluded.max_uses',(code,*vals));return {'ok':True}

def invoice(token,oid):
    with a.connect() as c:
        u=a.require(a.session(c,token));row,d=own(c,u,oid);status=order_status(c,oid)
        if status=='Awaiting test payment':raise a.Problem(409,'Test payment pending.')
        lines=['QWIQ  |  BEYOND ORDINARY','DEMONSTRATION ORDER RECEIPT - NOT A TAX INVOICE','Order: '+oid,'Date: '+d['date'],'Status: '+status,'Payment: '+d['payment'],'','Sample delivery: '+d['address']['name'],d['address']['line']+', '+d['address']['city']+' '+d['address']['postal'],'','ITEMS / INR']
        for l in d['lines']:lines.append(f"{l['brand']} {l['name']} x {l['quantity']} @ INR {l['price']:,} = INR {l['price']*l['quantity']:,}")
        lines+=['',f"Subtotal: INR {d['subtotal']:,}",f"Discount: INR {d['discount']:,}",f"Shipping: INR {d['shippingFee']:,}",f"Total: INR {d['total']:,}",'Refund: '+d['refund'],'','No real sale, shipment, tax or monetary refund.']
        return simple_pdf(lines)
def simple_pdf(lines):
    # Minimal text PDF, standard Helvetica; Unicode replaced for this demo receipt.
    wrapped=[part for line in lines for part in (textwrap.wrap(line,width=62) or [''])];pages=[wrapped[i:i+40] for i in range(0,len(wrapped),40)];objects=[b'<< /Type /Catalog /Pages 2 0 R >>',b'',b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];kids=[]
    for page in pages:
        pid=len(objects)+1;cid=pid+1;kids.append(f'{pid} 0 R');objects.append(f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents {cid} 0 R >>'.encode());cmd=['0.85 0.08 0.18 rg 40 790 515 5 re f','0 0 0 rg BT /F1 11 Tf 40 766 Td 17 TL']
        for line in page:
            s=line.encode('latin-1','replace').decode('latin-1').replace('\\','\\\\').replace('(','\\(').replace(')','\\)').replace('\r',' ').replace('\n',' ');cmd.append(f'({s}) Tj T*')
        stream=('\n'.join(cmd)+'\nET').encode('latin-1');objects.append(b'<< /Length '+str(len(stream)).encode()+b' >>\nstream\n'+stream+b'\nendstream')
    objects[1]=f'<< /Type /Pages /Kids [{" ".join(kids)}] /Count {len(kids)} >>'.encode();out=bytearray(b'%PDF-1.4\n');offsets=[0]
    for i,obj in enumerate(objects,1):offsets.append(len(out));out.extend(f'{i} 0 obj\n'.encode()+obj+b'\nendobj\n')
    x=len(out);out.extend(f'xref\n0 {len(offsets)}\n0000000000 65535 f \n'.encode());out.extend(''.join(f'{o:010d} 00000 n \n' for o in offsets[1:]).encode());out.extend(f'trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{x}\n%%EOF\n'.encode());return bytes(out)

DEMO_OPTIONS={'128 GB','256 GB','512 GB','8 GB RAM','16 GB RAM','24 GB RAM','20 oz','32 oz','XS','S','M','L','XL','XXL','Strap S/M','Strap M/L'} | {f'UK {n}' for n in range(5,13)} | {f'Waist {n} in' for n in range(28,39,2)}
