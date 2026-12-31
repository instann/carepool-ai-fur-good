import http from 'node:http';
import {readFileSync,mkdirSync,readdirSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import worker,{securityHeaders,modelCache} from './worker.mjs';
import {openDB} from './db.mjs';

const here=fileURLToPath(new URL('./',import.meta.url));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
export function verifiedModels(dir=join(here,'models'),mirror=join(here,'public/models')){
  const manifest=readFileSync(join(dir,'manifest.json'));
  if(hash(manifest)!=='465e7c0394f52e961014a6645495c3184c86a276fbec8770beaace5aedfd6b41')
    throw Error('Model manifest fingerprint mismatch');
  const records=JSON.parse(manifest);
  if(readdirSync(mirror).sort().join('/')!==Object.keys(records).sort().join('/'))
    throw Error('Public model allowlist mismatch');
  return new Map(Object.entries(records).map(([name,{bytes,sha256}])=>{
    const buffer=readFileSync(join(dir,name));
    if(buffer.length!==bytes||hash(buffer)!==sha256) throw Error('Model fingerprint mismatch · '+name);
    if(!buffer.equals(readFileSync(join(mirror,name))))throw Error('Public model fingerprint mismatch · '+name);
    return ['/models/'+name,buffer];
  }));
}
const files=new Set(['index.html','style.css','client.mjs','intake.mjs','photos.mjs','engine.mjs',
  'study.mjs','sandbox.mjs','shelter.mjs','evidence.json','milo.svg','luna.svg','pip.svg','manis.svg']);
const types={html:'text/html',css:'text/css',mjs:'text/javascript',svg:'image/svg+xml',json:'application/json'};
export function createServer(DB,models=verifiedModels()){
  return http.createServer(async(req,res)=>{
    const host='127.0.0.1:'+req.socket.localPort,origin='http://'+host;
    function send(status,body,type='application/json',cache='no-store'){
      res.writeHead(status,{...securityHeaders,'content-type':type+'; charset=utf-8','cache-control':cache});
      res.end(body);
    }
    try {
      if(req.headers.host!==host || (req.headers.origin && req.headers.origin!==origin))
        return send(403,'{}');
      const url=new URL(req.url,origin);
      if(url.origin!==origin||url.pathname!==req.url.split('?')[0]) return send(403,'{}');
      const path=url.pathname==='/'?'/index.html':url.pathname;
      if(path.startsWith('/api/')){
        if(!['GET','POST'].includes(req.method))return send(405,'{}');
        let body='';
        req.setEncoding('utf8');
        for await(const chunk of req){
          body+=chunk;
          if(body.length>(path==='/api/batches'?65536:8192))return send(413,'{}');
        }
        if(req.method==='POST' && req.headers['content-type']?.split(';')[0]!=='application/json')
          return send(415,'{}');
        const request=new Request(url,{method:req.method,headers:{'content-type':'application/json'},
          ...(req.method==='POST'?{body}:{})});
        const resp=await worker.fetch(request,{DB,DAILY_WRITE_LIMIT:process.env.DAILY_WRITE_LIMIT});
        return send(resp.status,await resp.text());
      }
      if(req.method!=='GET') return send(405,'{}');
      if(models.has(path))return send(200,models.get(path),types.mjs,modelCache);
      const name=path.slice(1);
      if(!files.has(name))return send(404,'{}');
      send(200,readFileSync(join(here,'public',name)),types[name.split('.').pop()]);
    }catch(e){console.error(e.message);send(500,'{"error":"Local service unavailable"}');}
  });
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const models=verifiedModels();
  const port=Number(process.env.PORT||8787);
  mkdirSync(join(here,'.local'),{recursive:true,mode:0o700});
  const DB=openDB(join(here,'.local','carepool.sqlite'));
  const server=createServer(DB,models);
  server.listen(port,'127.0.0.1',()=>console.log('Carepool local only · http://127.0.0.1:'+server.address().port));
  for(const sig of ['SIGTERM','SIGINT']) process.on(sig,()=>server.close(()=>DB.close()));
}
