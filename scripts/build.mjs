// ハブの入口のページ (public/index.html) と登録の一覧 (public/sites.json) を書き出す。
// 名前を出すために各サイトを取りに行くが、取れなくてもビルドは止めない (MCP は実行時に取り直す)。
import fs from "node:fs";
import path from "node:path";
import { loadRegistry, registeredSites } from "../lib/registry.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const OUT = path.join(ROOT, "public");
const site = (process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")).replace(/\/$/, "");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
const first = (o) => (o && typeof o === "object" ? Object.values(o)[0] : o ?? "");

const entries = registeredSites();
const { sites, errors } = await loadRegistry().catch(() => ({ sites: new Map(), errors: {} }));
const rows = entries
  .map((e) => {
    const host = new URL(e.wellKnown).host;
    const s = sites.get(host);
    const page = first(s?.page) || `https://${host}/`;
    return `<tr><td>${esc(s ? first(s.name) : host)}</td><td><a href="${esc(page)}">${esc(host)}</a></td><td>${s ? s.claims.filter((c) => c.status !== "retired").length : "—"}</td></tr>`;
  })
  .join("\n");

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "sites.json"), `${JSON.stringify(entries, null, 2)}\n`);
fs.writeFileSync(
  path.join(OUT, "index.html"),
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Open Thought Hub</title>
<style>body{font:16px/1.7 system-ui,sans-serif;max-width:46rem;margin:0 auto;padding:3rem 1.25rem;color:#111;background:#fafaf7}
h1{font-size:1.9rem}code,pre{background:#eee;border-radius:4px;padding:.1rem .35rem}pre{padding:.8rem 1rem;overflow-x:auto}
table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:.5rem .4rem;border-top:1px solid #ddd}a{color:#155e75}</style></head><body>
<h1>Open Thought Hub</h1>
<p>One MCP server for everyone who publishes their thought with <a href="https://github.com/GYact/open-thought">Open Thought</a>: claims with verbatim sources, objections with replies, and every change of mind. Ask your AI to find or compare people's positions, and it answers from what they actually wrote.</p>
<pre>claude mcp add --transport http open-thought ${esc(site)}/mcp</pre>
<p>Or add <code>${esc(site)}/mcp</code> as a custom connector in your AI client.</p>
<h2>People</h2>
<table><tr><th>Name</th><th>Site</th><th>Claims</th></tr>
${rows}
</table>
<p>Publish yours with the <a href="https://github.com/GYact/open-thought">template</a>, then add your <code>/.well-known/open-thought.json</code> to <a href="https://github.com/GYact/open-thought-hub/blob/main/sites.json">sites.json</a> by pull request.</p>
<p><small>Each claim belongs to its author; listing a site does not mean GYact agrees with it. Sites are added after review and removed if they are not their owner's own thought, attack a private person, or their owner asks (<a href="https://github.com/GYact/open-thought-hub#what-gets-listed">rules</a>). To request a removal or correction, <a href="https://github.com/GYact/open-thought-hub/issues">open an issue</a>.</small></p>
</body></html>`,
);
const failed = Object.keys(errors);
console.log(`[open-thought-hub] ${entries.length} registered, ${sites.size} loaded${failed.length ? `, unavailable: ${failed.join(", ")}` : ""}`);
