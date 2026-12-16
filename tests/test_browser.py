"""Isolated browser acceptance with inlined assets and API calls routed through TestClient.
No external network or live Vercel deployment is involved.
"""
import os,sys,pathlib,mimetypes,json
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from fastapi.testclient import TestClient
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
from api.index import app
BASE='https://qwiq.example';client=TestClient(app,base_url=BASE)

import base64,re

def document():
    root=ROOT/'public';html=(root/'index.html').read_text()
    html=re.sub(r'<link rel="stylesheet" href="([^"?]+)(?:\?[^" ]*)?">',lambda m:'<style>'+(root/m[1]).read_text()+'</style>',html)
    scripts=[]
    def collect(m):
        if m[1]!='/api/catalog':scripts.append((root/m[1]).read_text())
        return ''
    html=re.sub(r'<script defer src="([^"?]+)(?:\?[^" ]*)?"></script>',collect,html)
    setup="Object.defineProperty(window,'localStorage',{value:(()=>{const d=new Map();return {getItem:k=>d.get(k)??null,setItem:(k,v)=>d.set(k,String(v)),removeItem:k=>d.delete(k),clear:()=>d.clear()}})()}); window.fetch=async()=>({ok:true,json:async()=>({accounts:false,signup:false,user:null})});"
    html=html.replace('</body>','<script>'+setup+'</script>'+''.join('<script>'+s+'</script>' for s in scripts)+'</body>')
    def inline(m):
        asset=root/m[0]
        return 'data:image/'+{'.svg':'svg+xml','.webp':'webp','.jpg':'jpeg'}[asset.suffix]+';base64,'+base64.b64encode(asset.read_bytes()).decode() if asset.is_file() else m[0]
    return re.sub(r'assets/[\w-]+\.(?:svg|webp|jpg)',inline,html)
def api_call(path,data):
    r=client.post('/api/'+path,headers={'Origin':BASE},json=data or {})
    if r.status_code!=200:raise ValueError(r.text)
    return r.json()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    for width,height in [(1440,1000),(390,844)]:
        page=browser.new_page(viewport={'width':width,'height':height},service_workers='block');page.set_default_timeout(8000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.expose_function('testAgentAPI',api_call);page.set_content(document(),wait_until='load');page.evaluate('() => { accountAPI=async (path,data)=>window.testAgentAPI(path,data||{}); }');assert page.evaluate('window.QWIQ_CATALOG.length')==120
        assert page.locator('.product').count()==120;assert page.locator('#visualProduct').evaluate('(i)=>i.complete&&i.naturalWidth>0')
        page.locator('#mobileAccount' if width<600 else '#accountButton').click();page.locator('#registerTab').click()
        pwd=page.locator('[name=password]');cf=page.locator('[name=confirmPassword]');submit=page.locator('#authSubmit')
        for invalid in ['Aa!1234','alllower123!','ALLUPPER123!','NoNumber!','NoSymbol123','Ab! 12345']:
            pwd.fill(invalid);cf.fill(invalid);assert submit.is_disabled(),invalid
        pwd.fill('Aa!12345');cf.fill('Aa!12346');assert submit.is_disabled();cf.fill('Aa!12345');assert submit.is_enabled();assert page.locator('.password-rules .met').count()==6
        page.locator('#closePanel').click()
        page.locator('#floatingAssist' if width>=600 else '.mobile-nav [data-action="assist"]').click();page.locator('#chatInput').fill('Add cheapest wireless mouse to cart');page.locator('#chatInput').press('Enter')
        page.wait_for_function("document.querySelector('#messages').innerText.includes('Saved in this browser')")
        assert page.evaluate('Object.values(cart).reduce((a,b)=>a+b,0)')==1
        page.locator('#chatInput').fill('Compare laptops under ₹60000');page.locator('#chatInput').press('Enter');page.get_by_role('button',name='Open comparison table').wait_for()
        page.locator('#closeAssistant').click()
        # Department selection and price filters must change the actual listing set.
        page.locator('[data-market-group="Fashion"]').click();assert page.locator('.product').count()>0
        assert page.evaluate("[...document.querySelectorAll('#products [data-action=product][data-id]')].every(b=>marketGroup(byId(b.dataset.id))==='Fashion')")
        page.locator('#marketMax').fill('100');assert page.locator('.product').count()==0
        page.locator('#marketMax').fill('');page.locator('[data-market-group="Toys"]').click();assert page.locator('.product').count()==1
        assert page.locator('#products img').first.evaluate('(i)=>i.getAttribute("src")&&!i.getAttribute("src").includes("undefined")')
        page.locator('#products [data-action="product"]').first.click();assert 'teddy bear' in page.locator('#panelContent').inner_text().lower()
        page.locator('#closePanel').click();page.locator('#marketCamera').click();assert page.locator('input[capture="environment"]').count()==1;page.locator('#closePanel').click()
        page.locator('#promoRail [data-promo-id]').first.click();assert page.locator('#panelContent #mainImage').count()==1;page.locator('#closePanel').click()
        # Cart moves item to wishlist, shows discounts and history.
        page.evaluate("() => showCart()");assert 'Offers & price details' in page.locator('#panelContent').inner_text()
        page.locator('#promoForm input').fill('QWIQ10');page.locator('#promoForm button').click();assert page.evaluate('promo') is True
        assert page.locator('.market-saving').count()==1
        page.locator('[data-market-move]').first.click();assert page.evaluate('Object.keys(cart).length')==0 and page.evaluate('wishlist.size')>=1
        page.locator('#closePanel').click()
        page.locator('#mobileAccount' if width<600 else '#accountButton').click();assert page.locator('[data-market-account]').count()==16
        page.locator('#emailLogin').click();assert page.locator('#loginCodeForm').count()==1;assert page.locator('#loginConfirmCode').is_disabled()
        # Simulate UI provider responses only; real backend auth tests run separately.
        page.evaluate("() => { window.savedAccountAPI=accountAPI; accountAPI=async (path,data)=>path==='otp/login/request'?{challenge:'browser-test-challenge',message:'Provider accepted test request',resend_in:60}:path==='otp/login/verify'?Promise.reject(Error('Code expired or invalid.')):window.savedAccountAPI(path,data); }")
        page.locator('#loginCodeForm [name=email]').fill('example@example.test');page.locator('#loginSendCode').click();page.locator('.otp-digit').first.wait_for();assert page.locator('#loginResend').is_disabled()
        assert page.locator('.otp-digit').count()==6
        page.locator('.otp-digit').first.fill('1');assert page.locator('.otp-digit').nth(1).evaluate('(x)=>x===document.activeElement')
        page.locator('.otp-digit').first.evaluate("x=>{const data=new DataTransfer();data.setData('text/plain','123456');x.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));}")
        assert page.locator('.otp-digit').evaluate_all("x=>x.map(i=>i.value).join('')")=='123456';assert page.locator('#loginConfirmCode').is_enabled()
        page.locator('#loginConfirmCode').click();page.wait_for_function("document.querySelector('#loginCodeStatus').textContent.includes('invalid')");assert page.locator('#loginConfirmCode').is_disabled()
        page.locator('#loginChangeEmail').click();assert page.locator('#loginCodeForm [name=email]').is_enabled();page.evaluate('() => {accountAPI=window.savedAccountAPI;}');page.locator('[data-market-account="back"]').click()
        page.locator('[data-market-account="language"]').click();page.locator('#marketLang select').select_option('te');page.locator('#marketLang button').click();assert page.locator('[data-market-group="Fashion"]').inner_text()=='ఫ్యాషన్'
        page.locator('[data-market-account="privacy"]').click();page.locator('#marketPrivacy input').uncheck();page.locator('#marketPrivacy button').click();assert page.evaluate('marketState.recent.length')==0;assert not page.evaluate('marketState.personalize');page.locator('#closePanel').click()
        page.evaluate("() => showProduct('v12-toys-1')");assert page.evaluate('marketState.recent.length')==0;page.locator('#closePanel').click()
        assert page.evaluate("[...document.images].every(i=>!i.getAttribute('src')?.includes('undefined'))")
        assert not errors,errors;print('PASS browser: catalogue, hero, password checklist, mismatch, cart mutation, comparison, departments, filters, promotions, camera input, cart discounts/move, account menu and privacy',width,height,flush=True);page.close()
    browser.close()
client.close()
