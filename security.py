"""Local/staging defense in depth. Not a production HTTP stack."""
import collections, threading, time, os, re, json, logging
from urllib.parse import urlsplit

LOG=logging.getLogger('qwiq')
LOCK=threading.Lock()
BUCKETS=collections.OrderedDict()

def allowed_host(host):
    if not host or len(host)>255 or not re.fullmatch(r'[A-Za-z0-9.\-:\[\]]+',host): return False
    try:
        u=urlsplit('//'+host); port=u.port
        if port is not None and not 1<=port<=65535:return False
        return u.hostname in ('localhost','127.0.0.1','::1') or host.lower() in {x.strip().lower() for x in os.getenv('QWIQ_ALLOWED_HOSTS','').split(',') if x.strip()}
    except ValueError:return False

def same_origin(headers):
    host=headers.get('Host',''); origin=headers.get('Origin'); referer=headers.get('Referer')
    if headers.get('Sec-Fetch-Site','').lower() in ('cross-site','same-site'):return False
    if origin is not None and origin not in ('http://'+host,'https://'+host):return False
    if referer:
        try:
            u=urlsplit(referer)
            if u.scheme not in ('http','https') or u.netloc!=host:return False
        except ValueError:return False
    return True

def allow(ip,group,limit,window=60):
    now=time.monotonic(); key=(ip,group)
    with LOCK:
        q=BUCKETS.pop(key,collections.deque())
        while q and now-q[0]>=window:q.popleft()
        allowed=len(q)<limit
        if allowed:q.append(now)
        BUCKETS[key]=q
        while len(BUCKETS)>2048:BUCKETS.popitem(last=False)
        return allowed

def csp():
    # Existing UI uses inline CSS for dynamic styles; no inline JavaScript permitted.
    return "default-src 'self'; script-src 'self' https://checkout.razorpay.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.razorpay.com; connect-src 'self' https://api.bigdatacloud.net https://*.razorpay.com; frame-src https://*.razorpay.com; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' https://*.razorpay.com; worker-src 'self'; manifest-src 'self'"

def audit(c,actor,action,target=''):
    c.execute('INSERT INTO audit_log(at,actor,action,target) VALUES(?,?,?,?)',(int(time.time()),actor,action,str(target)[:120]))

def init(c):
    c.executescript('''CREATE TABLE IF NOT EXISTS audit_log(id INTEGER PRIMARY KEY,at INTEGER NOT NULL,actor INTEGER,action TEXT NOT NULL,target TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_listings_owner ON listings(owner);
    CREATE INDEX IF NOT EXISTS idx_media_owner ON media(owner);
    CREATE INDEX IF NOT EXISTS idx_addresses_user ON delivery_addresses(user_id);
    CREATE INDEX IF NOT EXISTS idx_orders_user ON commerce_orders(user_id);
    CREATE INDEX IF NOT EXISTS idx_events_order ON commerce_events(order_id,id);''')
