import re
import account_db as a
RULE='Use 8–20 characters with uppercase, lowercase, a number and a symbol (no spaces).'
def valid_password(p):
    return isinstance(p,str) and 8<=len(p)<=20 and not any(x.isspace() for x in p) and all(re.search(x,p) for x in (r'[A-Z]',r'[a-z]',r'[0-9]',r'[^A-Za-z0-9\s]'))
def init(c):
    cols={r[1] for r in c.execute('PRAGMA table_info(users)')}
    if 'email_verified' not in cols:c.execute('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0')
    if 'verification_method' not in cols:c.execute("ALTER TABLE users ADD COLUMN verification_method TEXT NOT NULL DEFAULT 'legacy'")
