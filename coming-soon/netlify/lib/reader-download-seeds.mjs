import p0 from "./reader-pdfs/ask-the-school-first.mjs";
import p1 from "./reader-pdfs/check-it-at-home.mjs";
import p2 from "./reader-pdfs/what-georgia-decided.mjs";
import p3 from "./reader-pdfs/start-your-own-school.mjs";
import p4 from "./reader-pdfs/what-public-school-really-costs.mjs";
// Original, approved reader PDFs, bundled without changing their bytes.
export const seedDownloads=[
  {
    "slug": "ask-the-school-first.pdf",
    "title": "Ask the School First",
    "description": "A printable parent letter requesting written answers about school AI and Gemini use.",
    "related": "Who Gave Google Permission?",
    "category": "Free Downloads",
    "approved": true,
    "revision": "reader-download-2027-01-02-ask-the-school-first",
    "hash": "50e0b724c2e6601281dcc07ec07f5e366c9b4a33036e7287858e012c36882b34"
  },
  {
    "slug": "check-it-at-home.pdf",
    "title": "Check It at Home",
    "description": "A checklist for checking Gemini access at home and following up with your child’s school.",
    "related": "Who Gave Google Permission?",
    "category": "Free Downloads",
    "approved": true,
    "revision": "reader-download-2027-01-02-check-it-at-home",
    "hash": "a7978399846f2a34d08ff1ff71a7278451151b117443509cbaaa687dc0fc9f12"
  },
  {
    "slug": "what-georgia-decided.pdf",
    "title": "What Georgia Decided",
    "description": "A guide to Georgia’s 2026 education legislation, when the changes take effect and questions families can ask their schools.",
    "related": "The Record | January 2027",
    "category": "Free Downloads",
    "approved": true,
    "revision": "reader-download-2027-01-02-what-georgia-decided",
    "hash": "b4df5806bcdf4bdbae2f78078ef6e089d704c7fdff317a4e076b79ec68ac644e"
  },
  {
    "slug": "start-your-own-school.pdf",
    "title": "Start Your Own School",
    "description": "A Georgia home study checklist for families considering homeschooling.",
    "related": "How's School, Georgia?",
    "category": "Free Downloads",
    "approved": true,
    "revision": "reader-download-2027-01-02-start-your-own-school",
    "hash": "26532f53c23d425b38a0e153c5467da83d8ad8dcd34940c8fe7ab7f316a769a9"
  },
  {
    "slug": "what-public-school-really-costs.pdf",
    "title": "What Public School Really Costs",
    "description": "A worksheet and binder guide to help families track school expenses.",
    "related": "Kitchen Table Money | January 2027",
    "category": "Free Downloads",
    "approved": true,
    "revision": "reader-download-2027-01-02-what-public-school-really-costs",
    "hash": "564bfae724238cdcf1fe7556a8a86023d164fb6e45f0bc4deee8e288b5d03b9b"
  }
];
const bytesByHash=new Map([["50e0b724c2e6601281dcc07ec07f5e366c9b4a33036e7287858e012c36882b34",p0],["a7978399846f2a34d08ff1ff71a7278451151b117443509cbaaa687dc0fc9f12",p1],["b4df5806bcdf4bdbae2f78078ef6e089d704c7fdff317a4e076b79ec68ac644e",p2],["26532f53c23d425b38a0e153c5467da83d8ad8dcd34940c8fe7ab7f316a769a9",p3],["564bfae724238cdcf1fe7556a8a86023d164fb6e45f0bc4deee8e288b5d03b9b",p4]]);
export const bundledPdf=hash=>bytesByHash.has(hash)?Buffer.from(bytesByHash.get(hash),"base64"):null;
// Preserve all existing catalog rows, including withdrawn entries and edited versions.
export function withSeedDownloads(rows){
  if (!rows.length) return rows;
  const missing=seedDownloads.filter(seed=>!rows.some(r=>r.slug===seed.slug||r.hash===seed.hash||r.title?.toLowerCase()===seed.title.toLowerCase()));
  return [...missing,...rows];
}

