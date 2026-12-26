// /api/future-cover/<id>   a future issue's cover, uploaded from the newsroom dashboard
import { magazineStore } from "../lib/future.mjs";

export default async (req, context) => {
  const id = context.params.id;
  if (!/^[a-z0-9]{1,40}$/.test(id || "")) return new Response("Not found", { status: 404 });
  const found = await magazineStore(context).getWithMetadata("covers/" + id, { type: "arrayBuffer" });
  if (!found) return new Response("Not found", { status: 404 });
  return new Response(found.data, {
    headers: {
      "content-type": found.metadata?.type || "image/jpeg",
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
};

export const config = { path: "/api/future-cover/:id" };
