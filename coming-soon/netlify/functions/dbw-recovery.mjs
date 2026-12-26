// Temporary, production-only recovery drill. Removed after the run.
import {getStore} from '@netlify/blobs';
import {createHash} from 'node:crypto';
import {staff,json} from '../lib/core.mjs';
import {isDeepStrictEqual} from 'node:util';

const names=['newsroom','history','magazine','volunteer'];
const id='dbw-20261226-a1';
const restricted=name=>getStore({name,consistency:'strong'});
const digest=data=>createHash('sha256').update(Buffer.from(data)).digest('hex');
const cfg={type:'json'};
const binary={type:'arrayBuffer'};
const index=async(sources)=> (await Promise.all(sources.map(async (s,i)=>{
 const rows=(await s.list()).blobs;
 return rows.map(({key,etag})=>({i,key,etag})).sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
}))).flat();
function assert(ok){if(!ok)throw Error('Comparison failed')}
async function copy(target,key,original,op){
 try{
 await target.set(key,original.data,{metadata:original.metadata||{},onlyIfNew:true});
 const check=await target.getWithMetadata(key,binary);
 assert(check&&isDeepStrictEqual(check.metadata||{},original.metadata||{})&&digest(check.data)===digest(original.data));
 return check;
 }catch(e){e.stage=op;throw e}
}
const count=(list)=>Object.fromEntries(names.map((name,i)=>[name,list.filter(x=>x.i===i).length]));
function summary(state){const {done,counts,bytes,started,verified,roles}=state;return {done,counts,bytes,started,verified,roles,id}}
export async function step(open,trace={}){
 trace.stage='inventory';
 const control=open(id+'-manifest');
 const sources=names.map(n=>open(n));
 let current=await control.getWithMetadata('progress',cfg);
 if(!current){
   const rows=await index(sources);
   trace.stage="baseline";trace.counts=count(rows);
   assert(rows.some(x=>x.i===0&&x.key.startsWith('users/')));
   const state={id,rows,counts:count(rows),done:0,bytes:0,roles:{},started:new Date().toISOString()};
   trace.stage='manifest';await control.setJSON('progress',state,{onlyIfNew:true});
   return summary(state);
 }
 const s=current.data;trace.counts=s.counts;trace.done=s.done;trace.stage='read';
 if(s.verified)return summary(s);
 const archives=names.map(n=>open(id+'-copy-'+n)), restores=names.map(n=>open(id+'-restore-'+n));
 const until=Date.now()+12000;
 let batch=0;
 while(s.done<s.rows.length && Date.now()<until && batch++<7){
  const rows=s.rows.slice(s.done,s.done+5);
  await Promise.all(rows.map(async row=>{
   const {i,key}=row;
   const item=await sources[i].getWithMetadata(key,binary);
   assert(item?.data);
   const archive=await copy(archives[i],key,item,'archive');
   const restore=await copy(restores[i],key,archive,'restore');
   row.bytes=restore.data.byteLength;row.sha256=digest(restore.data);s.bytes+=row.bytes;
   if(i===0&&key.startsWith('users/')){
    const user=JSON.parse(Buffer.from(restore.data).toString());
    const role=user.disabled?'disabled':user.role==='editor'&&user.publisher?'publisher':user.role;
    const label=['admin','editor','publisher','research','contributor','journalist','disabled'].includes(role)?role:'other';
    s.roles[label]=(s.roles[label]||0)+1;
   }
   if((i===0&&/^(articles|slugs|revisions|media-meta|autosave|series|emails)\//.test(key))||
      (i===1&&key.startsWith('entries/'))||(i===2&&key==='config/future-issues'))
     JSON.parse(Buffer.from(restore.data).toString());
  }));
  s.done+=rows.length;
 }
 if(s.done===s.rows.length){
  trace.stage='inventories';const [live,backup,rehearsal]=await Promise.all([sources,archives,restores].map(index));
  const keys=rows=>rows.map(x=>[x.i,x.key]);
  trace.stage="source changed";assert(isDeepStrictEqual(live,s.rows.map(({i,key,etag})=>({i,key,etag}))));
  trace.stage='check keys';assert(isDeepStrictEqual(keys(live),keys(backup))&&isDeepStrictEqual(keys(live),keys(rehearsal)));
  s.verified=new Date().toISOString();
 }
 trace.stage="progress";const result=await control.setJSON('progress',s,{onlyIfMatch:current.etag});
 assert(result.modified!==false);
 return summary(s);
}
const page=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>DBW recovery check</title><main><h1>DBW recovery check</h1>
<p>Administrator only. Copy the four DBW stores, restore to separate locations and compare. No live records will be overwritten.</p>
<button id="run">Start or resume the DBW recovery check</button><pre id="result" aria-live="polite">Ready</pre></main><script>
const button=document.querySelector('#run'),result=document.querySelector('#result');
button.onclick=async()=>{
 button.disabled=true;
 try {
  result.textContent='Checking the four stores…';
  for(let i=0;i<300;i++){
   const r=await fetch(location.pathname,{method:'POST',headers:{'X-DBW':'1'},cache:'no-store'});
   if(!r.ok)throw Error('Stopped. Status '+r.status+'. No verified completion. '+await r.text());
   const state=await r.json();
   result.textContent=JSON.stringify(state,null,2);
   if(state.verified)return;
  }
 }catch(err){result.textContent=err.message}finally{button.disabled=false}
};
</script></html>`;
export default async (req,context)=>{
 const url=new URL(req.url);
 const denied=()=>json({error:'Unavailable'},403);
 if(context.site?.id!=='cc3fac30-e329-440c-8c5e-bc3ce4f299e2'||context.deploy?.context!=='production'||url.origin!=='https://dbw-news.com'||!['GET','POST'].includes(req.method))return denied();
 if(req.method==='POST'&&(req.headers.get('origin')!==url.origin||req.headers.get('x-dbw')!=='1'))return denied();
 const account=restricted('newsroom');
 const user=await staff(req,{get:account.get.bind(account)});
 if(user?.role!=='admin')return denied();
 if(req.method==='GET')return new Response(page,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'private, no-store','X-Robots-Tag':'noindex, nofollow','content-security-policy':"default-src 'none'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'"}});
 const trace={};try{return json(await step(restricted,trace))}catch(e){return json({...trace,op:e.stage,kind:e.name,status:e.status||e.statusCode,check:e.message==='Comparison failed'},409)}
};
export const config={path:'/dbw-recovery-check'};

