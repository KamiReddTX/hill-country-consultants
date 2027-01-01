(()=>{
  const get=id=>document.getElementById("rr-"+id);
  const q=get("q"),category=get("cat");
  function apply(){
    const words=q.value.toLowerCase().trim().split(/\s+/);
    let n=0;
    for(const group of document.querySelectorAll(".rr-group")){
      const heading=group.querySelector("h2").textContent;
      const include=!category.value||heading===category.value;
      let hits=0;
      for(const item of group.querySelectorAll("article")){
        const value=(heading+" "+[...item.querySelectorAll("h3,p")].map(el=>el.textContent).join(" ")).toLowerCase();
        item.hidden=!include||!words.every(w=>value.includes(w));
        if(!item.hidden)hits++;
      }
      group.hidden=!include||!!(q.value.trim()&&!hits);
      n+=hits;
    }
    get("count").textContent=n?n+(n===1?" resource":" resources"):q.value.trim()?"No matches. Try another word or clear the filters.":"";
  }
  q.oninput=category.onchange=apply;
  get("clear").onclick=()=>{q.value=category.value="";apply();q.focus()};
  get("tools").hidden=false;
  const notice=document.createElement("p");
  notice.id="rr-unavailable";
  notice.hidden=true;
  notice.tabIndex=-1;
  notice.setAttribute("role","status");
  notice.textContent="This download is unavailable. You can search the other resources below.";
  get("tools").before(notice);
  function follow(){
    notice.hidden=true;
    if(!location.hash.startsWith("#download-"))return;
    const item=document.getElementById(location.hash.slice(1));
    q.value=category.value="";
    apply();
    const target=item?.matches(".rr-item")?item:notice;
    target.hidden=false;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:"start"});
  }
  apply();
  window.addEventListener("hashchange",()=>{
    // If a new file was added while this tab was open, fetch the current catalog once.
    // A fresh load uses follow() and never retries a withdrawn or missing entry.
    if(location.hash.startsWith("#download-")&&!document.getElementById(location.hash.slice(1))){
      location.reload();
      return;
    }
    follow();
  });
  window.addEventListener("pageshow",follow);
  follow();
})();
