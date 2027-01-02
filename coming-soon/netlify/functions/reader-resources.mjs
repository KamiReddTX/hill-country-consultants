import {store,staff,json,esc} from "../lib/core.mjs";
import {allArticles,isLive} from "../lib/newsroom.mjs";
import {siteStore} from "../lib/site.mjs";
import {renderPage,SITE} from "../lib/page.mjs";
import {root,readable,readCatalog,change,pdfKey,button,categories} from "../lib/resources.mjs";
import {bundledPdf} from "../lib/reader-download-seeds.mjs";

const headers={"cache-control":"private, no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer"};
const missing=()=>new Response("Resource unavailable",{status:404,headers});
const label="Surveys &amp; Downloadables";
// A survey lands on the resource card. Only the separate file URL starts a download.
function anchor(slug){
  return slug.endsWith(".pdf") ? "download-"+slug.slice(0,-4) : "";
}
function card(r,stories){
  const links=stories.filter(a=>a.resourceKeys.includes(r.slug));
  const names=links.map(a=>'<a href="/articles/'+esc(a.slug)+'">'+esc(a.title)+'</a>');
  if(r.related&&!links.some(a=>a.title.toLowerCase()===r.related.toLowerCase()))names.push(esc(r.related));
  const id=anchor(r.slug);
  const attrs=id?' id="'+esc(id)+'" tabindex="-1" aria-label="'+esc(r.title)+'"':'';
  return '<article class="rr-item"'+attrs+'><div><h3>'+esc(r.title)+'</h3><p>'+esc(r.description)+'</p>'+
  (names.length?'<p class="rr-related"><span>Related</span> '+names.join(" · ")+'</p>':'')+
  '</div><a class="btn" href="'+root+'/'+r.slug+'" aria-label="'+button(r)+' · '+esc(r.title)+'">'+button(r)+
  '<span aria-hidden="true">'+(r.category==="Free Downloads"?'↓':'↗')+'</span></a></article>';
}
async function library(req,rows,stories){
  const sections=categories.map((c,i)=>{
    const items=rows.filter(r=>r.category===c);
    return '<section class="rr-group" aria-labelledby="rr-'+i+'"><h2 id="rr-'+i+'">'+c+'</h2>'+
    (items.length?items.map(r=>card(r,stories)).join(""):'<p class="rr-empty">No '+c.toLowerCase()+' are open right now.</p>')+'</section>';
  }).join("");
  const main='<main id="main" class="rr"><div class="label">DBW News &nbsp; / &nbsp; Reader resources</div><h1>'+label+
    '</h1><p class="rr-intro">Find checklists, surveys and forms from DBW News and DBW Magazine.</p>'+
    '<div id="rr-tools" hidden><label>Search resources<input id="rr-q" type="search" placeholder="Search by topic, story or issue"></label>'+
    '<label>Category<select id="rr-cat"><option value="">All categories</option>'+categories.map(c=>'<option>'+c+'</option>').join("")+
    '</select></label><button type="button" id="rr-clear">Clear filters</button></div><p role="status" id="rr-count"></p>'+sections+'</main>';
  const page=await renderPage(req,{title:"Surveys & Downloadables · DBW News",description:"Download DBW reader checklists, take a survey or find a public form.",canonical:SITE+root,head:'<link rel="stylesheet" href="/reader-resources.css">',scripts:["/reader-resources.js"],main:main.replaceAll("$","$$$$")});
  page.headers.set("cache-control","no-store");
  return page;
}
export default async(req,ctx)=>{
  const path=new URL(req.url).pathname.replace(/\/+$/,""),st=siteStore(ctx);
  if(path==="/api/reader-resources"){
    if(req.method!=="POST")return json({error:"POST only."},405);
    const user=await staff(req,store("newsroom",ctx));
    if(!user||user.role!=="admin")return json({error:"Administrator sign-in required."},user?403:401);
    try{
      const form=await req.formData(), data=Object.fromEntries(form);
      const items=data.action==="list"?await readCatalog(st):await change(st,user,data,form.get("pdf"));
      return json({items:items.map(({slug,title,description,related,category,revision,approved,url})=>({slug,title,description,related,category,revision,approved,url,path:root+"/"+slug,redirect:approved&&anchor(slug)?root+"#"+anchor(slug):""}))});
    }catch(e){return json({error:e.message},400)}
  }
  if(!["GET","HEAD"].includes(req.method))return missing();
  const rows=(await readCatalog(st)).filter(readable);
  if(path===root){
    let stories=[];
    try{stories=(await allArticles(store("newsroom",ctx))).filter(a=>isLive(a)&&Array.isArray(a.resourceKeys)&&a.resourceKeys.length)}
    catch{console.warn("Related story links temporarily unavailable")}
    return library(req,rows,stories);
  }
  const row=rows.find(r=>root+"/"+r.slug===path);
  if(!row)return missing();
  if(row.url)return new Response(null,{status:302,headers:{...headers,location:row.url}});
  const data=(await st.get(pdfKey(row.hash),{type:"arrayBuffer"})) ?? bundledPdf(row.hash);
  if(!data)return missing();
  return new Response(req.method==="HEAD"?null:data,{headers:{...headers,"content-type":"application/pdf","content-disposition":'attachment; filename="'+row.slug+'"',"content-security-policy":"sandbox; default-src 'none'"}});
};
export const config={path:["/api/reader-resources","/surveys-downloadables","/surveys-downloadables/:resource"]};

