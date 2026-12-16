"""Explicit opt-in migration. Same additive migration also runs during API initialization."""
import os,pathlib
from dotenv import load_dotenv
load_dotenv(pathlib.Path(__file__).with_name('.env'))
from api import index as cloud
if not cloud.configured():raise SystemExit('Configure QWIQ_DATABASE_URL and QWIQ_ENABLE_CLOUD_PREVIEW=1 first.')
if input('Back up the configured database first. Existing sessions will be revoked once. Type MIGRATE to proceed: ')!='MIGRATE':raise SystemExit('Migration cancelled.')
cloud.db_ready()
print('Schema initialized. Existing customer and product records retained; legacy sessions and challenges revoked.')
