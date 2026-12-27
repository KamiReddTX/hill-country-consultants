// One-time DBW export. Read-only. Closed after the deployment window.
import {getStore} from '@netlify/blobs';
import {createHash,publicEncrypt,createCipheriv,randomBytes} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {staff} from '../lib/core.mjs';
import {isDeepStrictEqual} from 'node:util';
const pub="-----BEGIN PUBLIC KEY-----\nMIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAso0nHN51z1iP/6iJt3hD\nDGnh3JigHVM9Tqf0MWmFR2M+yJ0JlxXmOUHa7yVmMSHJ+EvqW87h0Wo5SaqLUKye\nUwLi0iJ/DD1dauQEyV9Nt0+Pb/C5HZe6IeCZ+qtKeC+LRub4PaG21vNtsQ2qLH9o\noPtAen4MZU8tWUlQ7Txvhs16QooWSlB21tiJcSvbP5BKKwExgQIqNVntjkvctB/j\nT7QJ7jmXwCFv5Cx2tv1rKTfa+99xsNOMQuiaJfXVWKP7yH3vbPJ7FPyhgxZw+PxZ\nJor0KqVOaEntYuUvUdsz/tJGfkQ2lo3QC1j6TD7/psb0N4jFk0pinCbTz2LLO0+P\nNG4miMQsyTmsLnMCcdieXgWZNvalVupjU6B/UuTEI2WuW32g9pqbefc6bnV0HsFK\nLVsare2J8N6gJAx2WbVIW1WozrKKj8PYwEJO1h1op1in0hzWBqll2/A6OoWZZwpp\nwAQroh4e0s17V7CMDqFphik1LtH5jjmmmgKBTBfb5TVhAgMBAAE=\n-----END PUBLIC KEY-----\n";
const site='cc3fac30-e329-440c-8c5e-bc3ce4f299e2', names=['newsroom','history','magazine','volunteer'];
const previous='dbw-20261226-a1';
const path='/dbw-private-backup';
const open=name=>getStore({name,consistency:'strong'});
const hash=x=>createHash('sha256').update(x).digest('hex');
function check(x){if(!x)throw Error('Mismatch')}
const safe={'cache-control':'private, no-store, max-age=0','X-Robots-Tag':'noindex, nofollow','referrer-policy':'no-referrer','x-content-type-options':'nosniff'};
const reply=(obj,status=200)=>new Response(JSON.stringify(obj),{status,headers:{...safe,'content-type':'application/json'}});
function seal(data){
 const key=randomBytes(32), iv=randomBytes(12);
 const enc=createCipheriv('aes-256-gcm',key,iv);
 const lock=publicEncrypt({key:pub,oaepHash:'sha256'},key);
 const ct=Buffer.concat([enc.update(data),enc.final()]);
 return Buffer.concat([lock,iv,enc.getAuthTag(),ct]).toString('base64');
}
async function list(s,i){
 const {blobs}=await s.list();
 return blobs.map(({key,etag})=>{check(key&&etag);return {i,key,etag}}).sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0)
}
async function inventory(st){
 const rows=(await Promise.all(names.map((name,i)=>list(st(name),i)))).flat();
 const old=await st(previous+'-manifest').get('progress',{type:'json'});
 check(old?.id===previous && old.verified && old.done===232 && old.rows.length===232 && old.bytes===14938718);
 check(rows.some(r=>r.i===0 && r.key.startsWith('users/')));
 const plan={site,names,rows,prior:old.rows.map(({i,key,bytes,sha256})=>({i,key,bytes,sha256})),priorTime:old.verified};
 return {plan,tag:hash(JSON.stringify(plan))}
}
async function read(store,r,prior){
 const res=await store.getWithMetadata(r.key,{type:'arrayBuffer'});
 check(res?.data);
 const data=Buffer.from(res.data),sha256=hash(data);
 if(prior)check(sha256===r.sha256 && data.length===r.bytes);
 else check(res.etag && String(res.etag).replace(/^"|"$/g,"")===String(r.etag).replace(/^"|"$/g,""));
 return {i:r.i,key:r.key,metadata:res.metadata||{},bytes:data.length,sha256,body:data.toString('base64')}
}
export async function turn(st,body){
 const {plan,tag}=await inventory(st);
 const total=plan.rows.length;
 const current=new Map(plan.rows.map((r,k)=>[JSON.stringify([r.i,r.key]),k]));
 const priorKeys=new Map(plan.prior.map(r=>[JSON.stringify([r.i,r.key]),r]));
 const removed=plan.prior.filter(r=>!current.has(JSON.stringify([r.i,r.key])));
 const count=total+removed.length;
 if(body.op==='start'||body.op==='end'){
  if(body.op==='end')check(body.tag===tag);
  const at=new Date().toISOString();
  return {count,tag,data:seal(gzipSync(JSON.stringify({op:body.op,tag,at,plan})))}
 }
 const {k,offset}=body;
 check(body.op==='read' && body.tag===tag && Number.isInteger(k)&&k>=0&&k<count && Number.isInteger(offset)&&offset>=0);
 const batch=await Promise.all([...plan.rows,...removed].slice(k,k+8).map(async (r,j)=>{
   const p=priorKeys.get(JSON.stringify([r.i,r.key]));
   const [now,old]=await Promise.all([k+j<total?read(st(names[r.i]),r,false):null,p?read(st(previous+'-copy-'+names[r.i]),p,true):null]);
   return {now,old:old&&isDeepStrictEqual(now,old)?'same':old}
 }));
 const bytes=gzipSync(JSON.stringify({op:'read',tag,k,batch}),{level:2});
 check(offset<bytes.length);
 const part=bytes.subarray(offset,offset+2250000);
 return {data:seal(part),next:offset+part.length===bytes.length?0:offset+part.length}
}
const page=`<!doctype html><html lang="en"><meta charset="utf-8"><title>DBW | Private backup</title>
<style>body{margin:10vh auto;padding:24px;max-width:650px;font:18px/1.55 system-ui;border-top:5px solid #a41111}button{padding:13px;background:#a41111;color:white;border:0;font:inherit}button:disabled{background:#555}</style>
<main><h1>DBW private backup</h1><p>Administrator only. Compare the newsroom, history, magazine and volunteer records with the December 26 archive and download an encrypted copy. The export makes no changes to the records.</p>
<button id="go">Download encrypted backup</button><p id="progress" role="status">Ready</p></main>
<script>
const go=document.getElementById('go'),statusBox=document.getElementById('progress');
async function request(obj){
 let res=await fetch(location.pathname,{method:'POST',headers:{'X-DBW':'1','Content-Type':'application/json'},body:JSON.stringify(obj),cache:'no-store'});
 if(!res.ok)throw Error('Stopped at '+res.status+'. No complete file was produced.');
 return res.json()
}
go.onclick=async()=>{
 go.disabled=true;
 try{
 statusBox.textContent='Checking DBW storage…';
 const first=await request({op:'start'}),tag=first.tag,blocks=[];
 for(let k=0;k<first.count;k+=8){
   statusBox.textContent='Comparing records '+(k+1)+' through '+Math.min(k+8,first.count)+' of '+first.count;
   let offset=0,parts=[];
   do{
    const r=await request({op:'read',tag,k,offset});
    parts.push(r.data);offset=r.next;
   }while(offset);
   blocks.push(parts)
 }
 const last=await request({op:'end',tag});
 const url=URL.createObjectURL(new Blob([JSON.stringify({first:first.data,blocks,last:last.data})],{type:'application/octet-stream'}));
 const a=document.createElement('a');a.href=url;a.download='DBW-encrypted-export.bin';document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),60000);
 statusBox.textContent='Encrypted download prepared. Verify the file independently before relying on it.';
 }catch(e){statusBox.textContent=e.message}finally{go.disabled=false}
};
</script></html>`;
export async function handle(req,ctx,st,authenticate){
 const url=new URL(req.url);
 const deny=()=>reply({error:'Unavailable'},403);
 if(Date.now()>=1798371730000 || ctx.site?.id!==site || ctx.deploy?.context!=='production' ||
    url.origin!=='https://dbw-news.com'||url.pathname!==path||url.search||!['GET','POST'].includes(req.method))return deny();
 if(req.method==='POST'&&(req.headers.get('origin')!==url.origin||req.headers.get('x-dbw')!=='1'||req.headers.get('content-type')!=='application/json'))return deny();
 const auth=st('newsroom');
 try{
  const user=await authenticate(req,{get:auth.get.bind(auth)});
  if(user?.role!=='admin')return deny();
  if(req.method==='GET')return new Response(page,{headers:{...safe,'content-type':'text/html; charset=utf-8','content-security-policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}});
  return reply(await turn(st,await req.json()));
 }catch{return reply({error:'No verified export'},409)}
}
export default async (req,ctx)=>handle(req,ctx,open,staff);
export const config={path:'/dbw-private-backup'};
