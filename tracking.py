"""Order-scoped optional locations. No synthetic courier locations or automatic GPS collection."""
import os, math, json, datetime
import account_db as a, management_db as m, commerce, security

def init(c):
    c.execute('CREATE TABLE IF NOT EXISTS order_locations(order_id TEXT NOT NULL REFERENCES commerce_orders(id), kind TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(order_id,kind))')
def point(lat,lon,label):
    if type(lat) not in (float,int) or type(lon) not in (float,int) or not math.isfinite(lat) or not math.isfinite(lon) or not -90<=lat<=90 or not -180<=lon<=180:raise a.Problem(400,'Invalid coordinates.')
    if not isinstance(label,str) or not label.strip() or len(label)>100:raise a.Problem(400,'Invalid location label.')
    return {'lat':round(lat,5),'lon':round(lon,5),'label':label.strip(),'at':datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds')}
def origin():
    try:return point(float(os.environ['QWIQ_STORE_LAT']),float(os.environ['QWIQ_STORE_LON']),os.environ.get('QWIQ_STORE_LABEL','Dispatch location'))
    except (KeyError,ValueError,a.Problem):return None

TRANSPORT={'bike','van','bus','car','plane','ship','train','truck','unknown'}
def delivery_estimate(data,source,drop,checkpoint,status):
    if status in ('Cancelled','Returned','Delivered','Completed','Awaiting test payment'):return {'text':status,'mode':'unknown'}
    mode=(checkpoint or {}).get('transport','unknown')
    eta=(checkpoint or {}).get('eta')
    if eta:return {'mode':mode,'eta':eta,'confirmed':True}
    distance=None
    if source and drop:
        a1,a2=map(math.radians,[source['lat'],drop['lat']])
        delta=math.radians(source['lon']-drop['lon'])
        distance=6371*math.acos(max(-1,min(1,math.sin(a1)*math.sin(a2)+math.cos(a1)*math.cos(a2)*math.cos(delta))))
    days=5 if distance is None else 2 if distance<50 else 3 if distance<350 else 4 if distance<900 else 5 if distance<1800 else 7
    if mode=='ship':days=max(10,days)
    elif data.get('shipping')=='Express':days=max(1,days-1)
    day=datetime.date.fromisoformat(data['date'][:10]);remaining=days
    while remaining:
        day+=datetime.timedelta(days=1)
        if day.weekday()<5:remaining-=1
    return {'mode':mode,'days':days,'date':day.isoformat(),'confirmed':False}

def dispatch(route,p,token):
    with a.connect() as c:
        c.execute('BEGIN IMMEDIATE');u=a.require(a.session(c,token));init(c)
        oid=p.get('id');action=p.get('action','view')
        if not isinstance(oid,str) or not 1<=len(oid)<=100:raise a.Problem(400,'Invalid order ID.')
        staff=route=='manage/tracking'
        if staff:
            m.require_staff(c,u,admin=True)
            row=c.execute('SELECT * FROM commerce_orders WHERE id=?',(oid,)).fetchone()
            if not row:raise a.Problem(404,'Order not found.')
            data=json.loads(row['data'])
        else:row,data=commerce.own(c,u,oid)
        kind='checkpoint' if staff else 'destination'
        if action=='gps' and (not staff or commerce.order_status(c,oid)!='Dispatched'):
            raise a.Problem(403,'Only staff may share a dispatched parcel position.')
        if action=='origin':
            if not staff:raise a.Problem(403,'Staff only.')
            kind='origin'
        if action in ('save','gps','origin'):
            if p.get('consent') is not True:raise a.Problem(400,'Confirm location sharing first.')
            loc=point(p.get('lat'),p.get('lon'),p.get('label'))
            if action=='gps':loc['gps']=True
            if kind=='checkpoint':
                mode=p.get('transport','unknown')
                if not isinstance(mode,str) or mode not in TRANSPORT:raise a.Problem(400,'Unknown transport mode.')
                loc['transport']=mode
                if p.get('eta'):
                    try:
                        stamp=datetime.datetime.fromisoformat(p['eta'].replace('Z','+00:00'))
                        if not stamp.tzinfo:raise ValueError
                        loc['eta']=stamp.isoformat()
                    except (TypeError,ValueError,AttributeError):raise a.Problem(400,'Invalid arrival time.')
            c.execute('INSERT INTO order_locations(order_id,kind,data) VALUES(?,?,?) ON CONFLICT(order_id,kind) DO UPDATE SET data=excluded.data',(oid,kind,json.dumps(loc)))
            if staff:security.audit(c,u['id'],'tracking_checkpoint',oid)
        elif action=='remove':
            c.execute('DELETE FROM order_locations WHERE order_id=? AND kind=?',(oid,kind))
            if staff:security.audit(c,u['id'],'tracking_checkpoint_removed',oid)
        elif action!='view':raise a.Problem(400,'Unknown tracking action.')
        pts={r['kind']:json.loads(r['data']) for r in c.execute('SELECT kind,data FROM order_locations WHERE order_id=?',(oid,))}
        # Staff tracking UI has no need to expose exact customer coordinates.
        if staff:pts.pop('destination',None)
        source=pts.get('origin') or (origin() if pts.get('checkpoint') else None)
        status=commerce.order_status(c,oid)
        estimate=delivery_estimate(data,source,pts.get('destination'),pts.get('checkpoint'),status)
        return {'id':oid,'lines':[{'id':x['id'],'quantity':x['quantity'],**({'variant':x['variant']} if x.get('variant') else {})} for x in data['lines']],'placedAt':data['date'],'routeConsent':data.get('routeConsent',False),'estimate':estimate,'status':status,'city':data.get('address',{}).get('city',''),'origin':source,'destination':pts.get('destination'),'checkpoint':pts.get('checkpoint'),'mode':'demo','events':[dict(e) for e in c.execute('SELECT status,at FROM commerce_events WHERE order_id=? ORDER BY id',(oid,))]}
