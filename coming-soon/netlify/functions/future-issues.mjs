// /api/future-issues   GET: the future issues readers see on the home page and Magazine page.
// The live site only reads this list; it is edited in the newsroom dashboard.
import { magazineStore, futureIssues } from "../lib/future.mjs";

export default async (req) => {
  if (req.method !== "GET") return new Response(JSON.stringify({ error: "Method not allowed." }), { status: 405, headers: { "content-type": "application/json" } });
  const { issues, saved } = await futureIssues(magazineStore());
  return new Response(JSON.stringify({ issues, saved }), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60" },
  });
};

export const config = { path: "/api/future-issues" };
