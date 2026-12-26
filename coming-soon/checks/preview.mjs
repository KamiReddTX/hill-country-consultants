// Run only in a disposable preview build directory. No production output is changed.
import {renameSync, cpSync, readFileSync, writeFileSync, readdirSync, existsSync} from "node:fs";
if (!["deploy-preview", "branch-deploy"].includes(process.env.CONTEXT))
  throw new Error("Preview build requires an explicit nonproduction context.");
const out="offline-preview";
if (existsSync(out)) throw new Error("Use a clean build directory.");
cpSync("public",out,{recursive:true});
for (const f of readdirSync(out,{recursive:true}).filter(p=>p.endsWith(".html"))) {
 const path=out+"/"+f;
 const html=readFileSync(path,"utf8").replace(/<form\b[^>]*(?:data-netlify|data-dbw-form)[^>]*>[\s\S]*?<\/form>/gi,
     '<p role="note">Submissions are disabled in this DBW preview.</p>');
 if (/<form\b[^>]*(?:data-netlify|data-dbw-form|\snetlify\b)/i.test(html)) throw new Error("Unrecognized intake form in "+f);
 writeFileSync(path,html);
}
// Keep the live sign-up delivery event outside the function bundle in disposable preview builds.
const event="netlify/functions/launch-list-to-sheet.mjs";
if (existsSync(event)) renameSync(event,out+".disabled-sheet-hook.mjs");
