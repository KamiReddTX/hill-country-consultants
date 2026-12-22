// /api/history-image/2026-12-06   the graphic uploaded at the desk for that day
import { getStore } from "@netlify/blobs";
import { isDate, today } from "../lib/history.mjs";

export default async (req, context) => {
  const date = context.params.date;
  // A day loaded ahead of time stays private until it arrives.
  if (!isDate(date) || date > today()) return new Response("Not found", { status: 404 });
  const store = getStore({ name: "history", consistency: "strong" }); // the live list, as /api/history
  const found = await store.getWithMetadata("images/" + date, { type: "arrayBuffer" });
  if (!found) return new Response("Not found", { status: 404 });
  return new Response(found.data, {
    headers: {
      "content-type": found.metadata?.type || "image/jpeg",
      "cache-control": "public, max-age=86400",
      "x-content-type-options": "nosniff",
    },
  });
};

export const config = { path: "/api/history-image/:date" };
