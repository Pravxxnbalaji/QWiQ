import sys,pathlib
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
from api.index import SEED,guest_chat
for p in SEED.values():
    result=guest_chat({'question':p['brand']+' '+p['name']})
    assert p['id'] in result['context'] and not result['actions'],p['id']
reply=guest_chat({'question':'give me ideas for a full black outfit'})
assert len(reply['products'])==4 and 'black' in reply['answer'].lower()
print('PASS',len(SEED),'brand/name searches and outfit suggestions')
for q,total in [('full black outfit under 7000',6092),('all-black formal outfit',12488),('full black outfit',11988)]:
    response=guest_chat({'question':q})
    assert sum(p['price'] for p in response['products'])==total
    assert len(response['products'])==4
assert not guest_chat({'question':'black outfit under 500'})['products']
for q in ['suggest me a outfit','suggest an office outfit','suggest an outfit without black']:
    result=guest_chat({'question':q})
    assert 'v11-clothing-2' in result['context'],result['answer']
    assert 'All-black' not in result['answer']
