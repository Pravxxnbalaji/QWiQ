"""Exercise the existing-installation upgrade twice in a disposable database."""
import os,sqlite3,sys,pathlib
from unittest.mock import patch
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
from api import index as api
class TestDB(sqlite3.Connection):
    def execute(self,query,*params):
        if 'to_regclass' in query:query='SELECT 1 AS installed'
        return super().execute(query,*params)
db=sqlite3.connect(':memory:',factory=TestDB)
db.row_factory=sqlite3.Row
db.executescript("""
CREATE TABLE auth_v13_schema(version integer);
INSERT INTO auth_v13_schema VALUES(13);
CREATE TABLE catalogue_versions(version text primary key);
INSERT INTO catalogue_versions VALUES('v19');
CREATE TABLE listings(id text primary key, owner integer, data text, stock integer);
CREATE TABLE brand_cards(name text primary key, image text, category text);
INSERT INTO listings VALUES('shoe-nike',8,'seller edit',4);
""")
with patch.object(api.a,'connect',return_value=db),patch.dict(os.environ,{'QWIQ_DATABASE_URL':'test'}):
    for _ in range(2):
        api.READY=False
        api.db_ready()
        assert db.execute('SELECT count(*) FROM listings').fetchone()[0]==221
        assert tuple(db.execute("SELECT owner,data,stock FROM listings WHERE id='shoe-nike'").fetchone())==(8,'seller edit',4)
        assert db.execute('SELECT count(*) FROM brand_cards').fetchone()[0]==107
db.close()
print('PASS repeat upgrade, 221 listings, 107 brands, existing seller and stock preserved')
