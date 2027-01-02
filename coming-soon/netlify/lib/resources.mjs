import {createHash} from "node:crypto";
import {clean,slugify,updateJSON,newId} from "./core.mjs";
import {seedDownloads,withSeedDownloads} from "./reader-download-seeds.mjs";

export const root="/surveys-downloadables";
export const categories=["Free Downloads","Surveys","Forms"];
export const key="reader-resources/catalog-v1";
export const pdfKey=hash=>"reader-resources/files/"+hash;
const drive="https://drive.usercontent.google.com/download?id=1c1ssINiphQPL2edMNjTcsdrDGV0uxly9&export=download";
const original="7b2f182aa9bb53efcf5172da901378e0bc3286691709957017b2e91a6d92f796";
const initial=[...seedDownloads,{
  slug:"pathways-paperwork-checklist.pdf", title:"Pathways Paperwork Checklist",
  description:"Keep track of your Georgia Pathways renewal date, the paperwork to gather and where to get help.",
  category:"Free Downloads", related:"Read This Before Your Medicaid Renewal",
  url:drive, sourceHash:original, approved:true, revision:"pathways-original"
}];
// The seed is a reference to the existing approved public file. An empty list never re-seeds it.
export const readCatalog=async st=>withSeedDownloads((await st.get(key,{type:"json"})) ?? structuredClone(initial));
export const button=r=>r.category==="Surveys"?"Take survey":r.category==="Forms"?"Open form":"Download PDF";
function assert(ok,message){if(!ok)throw new Error(message)}
function publicForm(raw){
  let u;
  try {u=new URL(raw)}catch{throw new Error("Enter the public form link.")}
  const {protocol,hostname:h,pathname:p}=u;
  // Respondent links only. No internal DBW media IDs, management links or prefilled data.
  assert(protocol==="https:"&&!u.port&&!u.username&&!u.password&&!u.search&&!u.hash&&(
    (["forms.monday.com","forms.monday.co","forms.workforms.com"].includes(h)&&/^\/forms\/[\w-]+\/?$/.test(p))||
    (h==="docs.google.com"&&/^\/forms\/d\/(e\/)?[\w-]+\/viewform\/?$/.test(p))||
    (h==="forms.gle"&&/^\/[\w-]+\/?$/.test(p))||
    (h==="airtable.com"&&/^\/(shr\w+|app\w+\/pag\w+\/form)\/?$/.test(p))||
    (h==="form.jotform.com"&&/^\/\d+\/?$/.test(p))||
    (h==="www.surveymonkey.com"&&/^\/r\/[\w-]+\/?$/.test(p))||
    (h==="form.typeform.com"&&/^\/to\/[\w-]+\/?$/.test(p))
  ),"Use a public respondent link without private details or tracking parameters. Check the supported form services.");
  return u.href.replace(/\/$/,"");
}
export function readable(r){
  if(!r || r.approved!==true || !categories.includes(r.category) || !/^[a-z0-9-]+(\.pdf)?$/.test(r.slug))return false;
  if(r.category==="Free Downloads")return r.slug.endsWith(".pdf") && (r.url===drive && r.sourceHash===original || !r.url&&/^[a-f0-9]{64}$/.test(r.hash));
  try{return !r.hash && !r.slug.endsWith(".pdf") && publicForm(r.url)===r.url}catch{return false}
}
export async function change(st,user,b,file){
  assert(user?.role==="admin"&&!user.disabled,"Administrators only.");
  const hide=b.action==="withdraw";
  assert(hide||b.action==="approve"&&b.approval==="public","Confirm public approval for this entry.");
  const title=clean(b.title,110),description=clean(b.description,360),related=clean(b.related,150);
  const category=b.category,pdf=category==="Free Downloads";
  const slug=b.slug||slugify(title,74)+(pdf?".pdf":"");
  let hash,bytes;
  if(!hide){
    assert(title&&description&&categories.includes(category)&&slugify(title,74),"Choose a category and enter a title and description.");
    if(file?.size){
      assert(pdf&&file.type==="application/pdf"&&file.size<=3*1024*1024,"Use a PDF up to 3 MB under Free Downloads.");
      bytes=Buffer.from(await file.arrayBuffer());
      assert(bytes.subarray(0,5).toString()==="%PDF-"&&bytes.subarray(-1024).includes("%%EOF"),"This file does not look like a complete PDF.");
      hash=createHash("sha256").update(bytes).digest("hex");
      assert(hash!==original,"The Pathways checklist is already linked. Edit its existing entry.");
    }
  }
  return updateJSON(st,key,async rows=>{
    rows=withSeedDownloads(rows);
    const old=rows.find(r=>r.slug===slug);
    assert(b.slug?old&&b.revision===old.revision:!old,"That address already exists or someone edited it. Reopen the existing entry.");
    const audit={by:user.id,at:new Date().toISOString(),revision:newId()};
    if(hide){
      assert(old&&old.approved,"Select a public resource.");
      return rows.map(r=>r===old?{...old,...audit,approved:false}:r);
    }
    assert(!old||pdf===(old.category==="Free Downloads"),"Keep this URL as the same file or link type.");
    const r={...audit,slug,title,description,related,category,approved:true};
    if(pdf){
      assert(!b.url,"Use an approved PDF upload.");
      if(hash||old?.hash)r.hash=hash||old.hash;
      else if(old?.url===drive){r.url=drive;r.sourceHash=original}
      else throw Error("Choose a PDF.");
    }else r.url=publicForm(b.url);
    assert(readable(r),"Invalid public resource.");
    assert(!rows.some(x=>x!==old&&(x.title.toLowerCase()===title.toLowerCase()||r.url&&x.url===r.url||r.hash&&x.hash===r.hash)),"This title or resource is already in the library. Edit the existing entry.");
    if(bytes)await st.set(pdfKey(hash),new Uint8Array(bytes),{onlyIfNew:true});
    return old?rows.map(x=>x===old?r:x):[r,...rows];
  },initial);
}

// Articles store stable resource keys only. Resolve the current public version at read time.
export async function options(st){
  return (await readCatalog(st)).filter(readable).map(({slug,title,category})=>({slug,title,category}));
}
export function selectedResources(choices,keys){
  const selected=new Set(Array.isArray(keys)?keys:[]);
  return choices.filter(r=>selected.has(r.slug));
}
export function articleLink(r){
  return root+(r.category==="Free Downloads"?"#download-"+r.slug.slice(0,-4):"/"+r.slug);
}

