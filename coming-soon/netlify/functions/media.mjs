// /api/media          POST (staff): upload a photo or document → { id, url }
// /api/media/<id>     GET: photos; documents only after an editor publishes them with a live article.
import { store, json, staff, clean, newId } from "../lib/core.mjs";
import { moveFromPreview } from "../lib/move.mjs";

const IMAGES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const DOCS = ["application/pdf", "text/plain", "text/csv", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"];
const MAX = 5.5 * 1024 * 1024; // a Netlify function can take about 6 MB per request

export default async (req, context) => {
  await moveFromPreview(context); // one time: bring the newsroom over from its preview copy
  const st = store("newsroom", context);
  const id = context.params?.id;
  if (req.method === "GET" && id) {
    const meta = await st.get("media-meta/" + clean(id, 40), { type: "json" });
    if (!meta || (meta.kind === "document" && !meta.public)) return new Response("Not found", { status: 404 });
    const data = await st.get("media/" + meta.id, { type: "arrayBuffer" });
    if (!data) return new Response("Not found", { status: 404 });
    return new Response(data, { headers: {
      "content-type": meta.type, "cache-control": meta.kind === "document" ? "public, max-age=300" : "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      ...(meta.kind === "document" ? { "content-disposition": 'inline; filename="' + meta.name.replace(/[^\w.\- ]/g, "_") + '"' } : {}),
    } });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const me = await staff(req, st);
  if (!me) return json({ error: "Please sign in again." }, 401);
  let form;
  try { form = await req.formData(); } catch { return json({ error: "That file did not arrive. Try again." }, 400); }
  const f = form.get("file");
  if (!f || typeof f !== "object" || !f.size) return json({ error: "Choose a file." }, 400);
  if (f.size > MAX) return json({ error: "That file is too large. Keep uploads under 5 MB (photos are shrunk automatically)." }, 400);
  const kind = IMAGES.includes(f.type) ? "image" : DOCS.includes(f.type) ? "document" : "";
  if (!kind) return json({ error: "Upload a photo (JPG, PNG, WebP, GIF) or a document (PDF, Word, Excel, CSV, text)." }, 400);
  const mid = newId();
  await st.set("media/" + mid, await f.arrayBuffer());
  const meta = { id: mid, kind, type: f.type, name: clean(f.name, 200) || "file", size: f.size, public: false, by: me.id, at: new Date().toISOString() };
  await st.setJSON("media-meta/" + mid, meta);
  return json({ id: mid, url: "/api/media/" + mid, kind, name: meta.name });
};

export const config = { path: ["/api/media", "/api/media/:id"] };
