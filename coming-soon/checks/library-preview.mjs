// Local rehearsal only. No platform calls, production accounts, secrets or persistent stores.
import {registerHooks} from "node:module";
import {createServer} from "node:http";
import {readFileSync,readdirSync,existsSync} from "node:fs";
import {extname} from "node:path";
import assert from "node:assert/strict";
const sandbox="resource-demo",ctx={deploy:{id:sandbox,context:"deploy-preview"}};
const db=new Map();
globalThis.dbwMemory=({name})=>{
  assert(name.endsWith("-sandbox-"+sandbox));
  if(!db.has(name))db.set(name,new Map());
  const m=db.get(name);
  const set=async(k,v,opt={})=>{
    if(opt.onlyIfNew&&m.has(k))return {modified:false};
    m.set(k,structuredClone(v));return {modified:true};
  };
  return {delete:async k=>m.delete(k),set,setJSON:set,get:async k=>structuredClone(m.get(k))??null,getWithMetadata:async k=>m.has(k)?{data:structuredClone(m.get(k)),etag:"fixture"}:null,
    list:async({prefix=""}={})=>({blobs:[...m.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key}))})};
};
registerHooks({resolve(id,c,next){if(id==="@netlify/blobs")return {shortCircuit:true,url:"data:text/javascript,export const getStore=globalThis.dbwMemory"};return next(id,c)}});
const {store,sign}=await import("../netlify/lib/core.mjs");
const {default:handler}=await import("../netlify/functions/reader-resources.mjs");
const {renderFooter}=await import("../netlify/lib/site-compose.mjs");
const {checkNewPath}=await import("../netlify/lib/site.mjs");
const {root,key,change}=await import("../netlify/lib/resources.mjs");
const staffStore=store("newsroom",ctx),site=store("site",ctx),sessions={};
for(const role of ["admin","editor","journalist","designer"]){
  await staffStore.setJSON("users/"+role,{id:role,name:"Practice "+role,role});
  sessions[role]="dbw_staff="+await sign(staffStore,{t:"s",uid:role,iat:Date.now(),exp:Date.now()+3600000});
}
globalThis.fetch=async url=>{
  const p=new URL(url).pathname;assert.equal(p,"/page-template.html");
  return new Response(readFileSync("public"+p));
};
const base="http://127.0.0.1";
const get=(path)=>handler(new Request(base+path),ctx);
const call=async(fields,role="admin",header=true,file)=>{
  let f=new FormData();for(const [k,v] of Object.entries(fields))f.set(k,v);
  if(file)f.set("pdf",new Blob([file],{type:"application/pdf"}),"demo.pdf");
  return handler(new Request(base+"/api/reader-resources",{method:"POST",body:f,headers:{cookie:sessions[role]||"",...(header?{"x-dbw":"1"}:{})}}),ctx);
};
let footers=0;
for(const name of readdirSync("public").filter(f=>f.endsWith(".html"))){
  const src=readFileSync("public/"+name,"utf8");
  if(src.includes("<footer")){footers++;assert.equal(src.split(root).length,2);assert(src.indexOf(root)>src.indexOf("<footer"))}
  else assert(!src.includes(root));
}
for(const groups of [[],[{links:[{label:"DBW",href:"/"}]}],JSON.parse(readFileSync("public/_site/site.json")).footer.groups]){
  const footer=renderFooter({groups});assert.equal(footer.split(root).length,2);
}
assert(checkNewPath(root,[]).error);assert(checkNewPath(root+"/test",[]).error);
console.log("PASS footer only on "+footers+" built shells, plus standard, empty and customized editor footers");
const valid={action:"approve",approval:"public",title:"Example form",category:"Forms",description:"Test",url:"https://forms.monday.com/forms/fictional"};
for(const role of ["anon","editor","journalist","designer"])assert.equal((await call(valid,role)).status,role==="anon"?401:403);
assert.equal((await call(valid,"admin",false)).status,401);
for(const patch of [{approval:""},{url:"https://dbw-news.com/api/media/private"},{url:"https://dbw-news.monday.com/boards/123"},{url:"javascript:void(0)"},{url:"https://forms.monday.com/forms/id?email=a"},{category:"Free Downloads",url:""}])assert.equal((await call({...valid,...patch})).status,400);
assert.equal((await call({...valid,category:"Free Downloads",url:""},"admin",true,"fake")).status,400);
assert.equal(await site.get(key),null);
console.log("PASS role restrictions, missing approval, private addresses, invalid upload and request protections");
const initial=(await (await call({action:"list"})).json()).items[0];
assert.equal((await get(root+"/"+initial.slug)).status,302);
assert.equal((await get(root+"/internal.pdf")).status,404);
const fake=await call(valid);assert.equal(fake.status,200);
const current=(await fake.json()).items[0];
assert.equal((await get(current.path)).headers.get("location"),valid.url);
assert.equal((await call({...valid,title:"Other"})).status,400);
assert.equal((await call({...valid,slug:current.slug,revision:"old"})).status,400);
assert.equal((await call({...current,action:"withdraw"})).status,200);
assert.equal((await get(current.path)).status,404);
assert(!(await (await get(root)).text()).includes("Example form"));
assert.equal((await call({...initial,action:"withdraw"})).status,200);
assert.equal((await get(root+"/"+initial.slug)).status,404);
console.log("PASS direct links, duplicates, stale updates, removal and seed withdrawal");
db.get("site-sandbox-"+sandbox).clear();
const mime={".css":"text/css",".js":"text/javascript",".mjs":"text/javascript",".html":"text/html",".png":"image/png"};
const srv=createServer(async(req,res)=>{
 try {
   const url=new URL(req.url,base),p=url.pathname;
   if(p==="/"||p==="/newsroom"||existsSync("public"+p)&&mime[extname(p)]){
     const path=p==="/"?"/index.html":p==="/newsroom"?"/newsroom.html":p;
     res.writeHead(200,{"Content-Type":mime[extname(path)]});res.end(readFileSync("public"+path));return;
   }
   const endpoint=p.startsWith("/articles/")?"article-page":p.startsWith("/api/")?p.slice(5):"reader-resources";
   if(!["staff","articles","reader-resources","article-page"].includes(endpoint))return res.writeHead(404).end();
   const api=(await import("../netlify/functions/"+endpoint+".mjs")).default;
   const bytes=[];for await(const chunk of req)bytes.push(chunk);
   const r=await api(new Request(base+req.url,{method:req.method,headers:{...req.headers,cookie:sessions[req.headers["x-fixture-role"]]||""},body:bytes.length?Buffer.concat(bytes):null}),{...ctx,params:{slug:p.split("/").pop()}});
   res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
 }catch(e){console.error(e);res.writeHead(500).end()}
});
srv.listen(0,"127.0.0.1",()=>console.log("READY "+srv.address().port));
