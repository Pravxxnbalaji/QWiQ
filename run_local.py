"""Loopback-only local gateway with the same real production auth adapter."""
import os,pathlib
from dotenv import load_dotenv
load_dotenv(pathlib.Path(__file__).with_name('.env'))
os.environ['QWIQ_LOCAL_DEV']='1'
from fastapi import FastAPI,Request
from fastapi.staticfiles import StaticFiles
from api import index as cloud
app=FastAPI(docs_url=None,redoc_url=None,openapi_url=None)
@app.api_route('/api/{path:path}',methods=['GET','POST'])
async def gateway(req:Request,path:str):return await cloud.handle(req,path)
@app.get('/healthz')
async def health(req:Request):return await cloud.handle(req,'healthz')
@app.get('/media/{ident}')
async def media(req:Request,ident:str):return await cloud.handle(req,'media/'+ident)
app.mount('/',StaticFiles(directory=pathlib.Path(__file__).parent/'public',html=True),name='public')
if __name__=='__main__':
    import uvicorn
    uvicorn.run(app,host='127.0.0.1',port=8000,access_log=False)
