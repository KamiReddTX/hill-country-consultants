// Loaded only by the newsroom. Each write is separately authorized by the server.
export async function openLibrary(view,{h,toast,select,field,setDirty,reload},fromStory){
  const panel=h("section");
  view.append(panel);
  async function post(data){
    const res=await fetch("/api/reader-resources",{method:"POST",headers:{"x-dbw":"1"},credentials:"same-origin",body:data});
    const payload=await res.json();
    if(!res.ok)throw Error(payload.error||"Resource was not saved.");
    return payload.items;
  }
  function button(text,onclick,primary=false){
    return h("button",{type:"button",class:primary?"btn":"btn btn--ink",text,onclick});
  }
  const row=(...kids)=>h("div",{class:"nr__actions"},kids);
  if(fromStory){edit();return}
  const list=new FormData();list.set("action","list");
  const entries=await post(list);
  if(!panel.isConnected)return;
  panel.append(h("h1",{text:"Surveys & Downloadables"}),h("p",{class:"note",text:"Only approved public materials belong here. Never upload private evidence, consent records or internal forms."}),
    row(button("Add resource",()=>edit(),true),h("a",{href:"/surveys-downloadables",target:"_blank",rel:"noopener",text:"View library ↗"})));
  for(const item of entries){
    const link=location.origin+item.path;
    const copier=(label,address)=>button(label,async()=>{
      try{await navigator.clipboard.writeText(address);toast(label==="Copy survey redirect"?"Survey redirect copied.":"URL copied.")}
      catch{prompt(label,address)}
    });
    const copy=copier(item.redirect?"Copy PDF link":"Copy public URL",link);
    const redirect=item.redirect?copier("Copy survey redirect",location.origin+item.redirect):null;
    if(redirect)redirect.title="Open this download on the library page after a survey";
    const withdraw=button("Withdraw",async()=>{
      if(!confirm("Remove “"+item.title+"” from the library? Its DBW link will stop working. External files or surveys keep their own settings."))return;
      const data=new FormData();
      for(const [k,v] of Object.entries({action:"withdraw",slug:item.slug,revision:item.revision}))data.set(k,v);
      try{await post(data);reload()}catch(err){toast(err.message,true)}
    });
    panel.append(h("hr"),h("p",{class:"label",text:item.category+" · "+(item.approved?"Public":"Withdrawn")}),
      h("h2",{text:item.title}),h("p",{text:item.description}),
      item.approved?h("p",{style:"overflow-wrap:anywhere"},[h("a",{href:item.path,text:link,target:"_blank",rel:"noopener"})]):h("p",{text:"This address is reserved."}),
      row(button("Edit",()=>edit(item),true),item.approved?copy:null,redirect,item.approved?withdraw:null));
    if(redirect)panel.append(h("p",{class:"fine",text:"Use the survey redirect to show this entry and its download button. The PDF link opens the file directly."}));
  }
  function edit(item={}){
    const form=h("form",{style:"max-width:680px"});
    const title=h("input",{name:"title",required:true,maxlength:110,value:item.title||""});
    const desc=h("textarea",{name:"description",rows:3,required:true,maxlength:360,value:item.description||""});
    const related=h("input",{name:"related",maxlength:150,value:item.related||""});
    const types=["Free Downloads","Surveys","Forms"].filter(c=>!item.slug||item.slug.endsWith(".pdf")===(c==="Free Downloads"));
    const category=select("category",types.map(t=>[t,t]),item.category);
    if(fromStory)category.disabled=true;
    const pdf=h("input",{type:"file",name:"pdf",accept:"application/pdf,.pdf"});
    const url=h("input",{name:"url",type:"url",placeholder:"https://",value:item.category==="Free Downloads"?"":item.url||""});
    const upload=field("Approved PDF",pdf,item.slug?"Keep empty to retain the current PDF. A replacement keeps this public URL.":"Choose a PDF up to 3 MB.");
    const link=field("Public respondent link",url,"Use the public share link from monday.com, Google Forms, Airtable, Jotform, SurveyMonkey or Typeform. Remove any private or tracking parameters.");
    const approval=h("input",{type:"checkbox",name:"approval",value:"public",required:true});
    const submit=h("button",{class:"btn",type:"submit",text:"Approve and publish resource"});
    function toggle(){
      const download=category.value==="Free Downloads";
      pdf.disabled=upload.hidden=!download;pdf.required=download&&!item.slug;
      url.disabled=link.hidden=download;url.required=!download;
    }
    category.onchange=toggle;toggle();
    form.oninput=e=>{if(e.target!==approval)approval.checked=false;setDirty(true)};
    const error=h("p",{class:"err",role:"alert",hidden:true});
    form.append(field("Title",title),field("Short description",desc),fromStory?h("p",{class:"fine",text:"The article link will appear when the story is public."}):field("Related article or magazine issue (optional)",related),
      field("Category",category),upload,link,h("label",{class:"nr__chk",style:"display:flex;gap:8px;margin:18px 0;line-height:1.5"},[approval," I checked this resource and approve it for public access without signing in."]),error,
      row(submit,button("Cancel",()=>{if(confirm("Discard these edits?"))reload()})));
    form.onsubmit=async e=>{
      e.preventDefault();
      if(!approval.checked||submit.disabled)return;
      if(pdf.files[0]?.size>3*1024*1024&&!pdf.disabled){error.hidden=false;error.textContent="Choose a PDF up to 3 MB.";return}
      if(!confirm("Publish “"+title.value+"” to the public resource library?"))return;
      const data=new FormData(form);
      data.set("action","approve");
      if(fromStory)data.set("category","Free Downloads");
      if(item.slug){data.set("slug",item.slug);data.set("revision",item.revision)}
      submit.disabled=true;
      try{const entries=await post(data);if(panel.isConnected){toast("Resource published.");if(fromStory)fromStory(entries[0]);else reload()}}
      catch(err){submit.disabled=false;error.hidden=false;error.textContent=err.message}
    };
    panel.replaceChildren(h("h1",{text:item.slug?"Edit resource":"Add resource"}),h("p",{class:"note",text:fromStory?"Only upload an approved public PDF. Confirming publishes the PDF immediately. Save the article separately to keep the selection.":"Public reader materials only. Check the file or open the link signed out before approving. Your changes go live when you confirm."}),form);
    title.focus();
  }
}
