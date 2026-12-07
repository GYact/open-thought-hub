// 登録されたサイトの /.well-known/open-thought.json と thought.json を取り、検査して束ねる。
// 取れたものはプロセス内に 1 時間持ち、取り直しに失敗したサイトは前に取れた分を使い続ける。
// サイトの文章は他人が書いた引用のデータなので、長さを切り、制御文字を落としてから渡す。
import fs from "node:fs";

const TTL_MS = 60 * 60_000;
const FETCH_TIMEOUT_MS = 8_000;
const MAX_WELL_KNOWN_BYTES = 64 * 1024;
const MAX_THOUGHT_BYTES = 3 * 1024 * 1024;
const MAX_CLAIMS_PER_SITE = 2000;
const MAX_TEXT = 600;
const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TYPES = new Set(["position", "principle", "observation", "hypothesis", "question", "objection"]);
const STATUSES = new Set(["held", "exploring", "answered", "open", "retired"]);

export function registeredSites() {
  // OPEN_THOUGHT_SITES は手元の試験用 (JSON の配列)。本番は repo の sites.json だけを読む
  const raw = process.env.OPEN_THOUGHT_SITES ?? fs.readFileSync(new URL("../sites.json", import.meta.url), "utf-8");
  return JSON.parse(raw).filter((s) => typeof s?.wellKnown === "string");
}

const allowedScheme = (u) => u.protocol === "https:" || (process.env.OPEN_THOUGHT_SITES !== undefined && u.protocol === "http:" && u.hostname === "127.0.0.1");

// 転送は自分で追い、毎回スキームとホストを見直す (別のホストへ飛ばされて読まないため)。
// 本文は上限を超えた時点で読むのをやめる (全部溜めてから長さを見ると上限が効かない)。
async function fetchJson(url, maxBytes, host = new URL(url).host) {
  let target = new URL(url);
  for (let hop = 0; hop <= 3; hop++) {
    if (!allowedScheme(target) || target.host !== host) throw new Error("redirected off the site or to non-https");
    const res = await fetch(target, { redirect: "manual", signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { accept: "application/json" } });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      await res.body?.cancel();
      if (!loc) throw new Error(`HTTP ${res.status} without location`);
      target = new URL(loc, target);
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (Number(res.headers.get("content-length") ?? 0) > maxBytes) throw new Error("too large");
    const reader = res.body.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error("too large");
      }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf-8"));
  }
  throw new Error("too many redirects");
}

const clean = (v) =>
  typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "").slice(0, MAX_TEXT) : undefined;
const cleanLocalized = (o) => {
  if (!o || typeof o !== "object") return null;
  const out = {};
  for (const [lang, text] of Object.entries(o).slice(0, 8)) {
    if (/^[a-z]{2}(-[A-Za-z]{2})?$/.test(lang) && typeof text === "string" && text.trim()) out[lang] = clean(text);
  }
  return Object.keys(out).length ? out : null;
};
const cleanUrl = (u) => {
  if (typeof u === "string") return /^https:\/\//.test(u) ? u.slice(0, 500) : null;
  if (u && typeof u === "object") return cleanLocalized(Object.fromEntries(Object.entries(u).filter(([, v]) => /^https:\/\//.test(String(v)))));
  return null;
};
const ids = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === "string" && ID_RE.test(x)).slice(0, 50) : []);

/** thought.json を検査して、ハブが渡す形に寄せる。形が違うサイトは載せない */
export function normalizeThought(data, host) {
  if (!data || typeof data !== "object" || !/^1\.\d+$/.test(String(data.openThought ?? ""))) throw new Error("not Open Thought 1.x");
  const name = cleanLocalized(data.author?.name);
  if (!name || !Array.isArray(data.claims)) throw new Error("author.name or claims missing");
  const claims = [];
  for (const c of data.claims.slice(0, MAX_CLAIMS_PER_SITE)) {
    const statement = cleanLocalized(c?.statement);
    if (!ID_RE.test(String(c?.id ?? "")) || !TYPES.has(c?.type) || !STATUSES.has(c?.status) || !statement) continue;
    const src = c.source ?? {};
    claims.push({
      id: c.id,
      type: c.type,
      status: c.status,
      statement,
      source:
        src.kind === "approved"
          ? { kind: "approved", approved: clean(src.approved) }
          : { kind: src.kind === "essay" ? "essay" : "url", url: cleanUrl(src.url), quote: clean(src.quote), ...(src.responseQuote ? { responseQuote: clean(src.responseQuote) } : {}) },
      ...(c.type === "objection" ? { respondsTo: ids(c.respondsTo), response: cleanLocalized(c.response) } : {}),
      objections: ids(c.objections),
      related: ids(c.related),
      since: clean(c.since) ?? null,
      updated: clean(c.updated) ?? null,
      url: cleanUrl(c.url),
      history: (Array.isArray(c.history) ? c.history.slice(0, 50) : []).map((h) => ({
        statement: cleanLocalized(h?.statement),
        until: clean(h?.until),
        reason: cleanLocalized(h?.reason),
      })),
      retired: c.retired ? { on: clean(c.retired.on), reason: clean(c.retired.reason), replacedBy: ID_RE.test(String(c.retired.replacedBy ?? "")) ? c.retired.replacedBy : null } : null,
    });
  }
  return {
    person: host,
    name,
    title: cleanLocalized(data.title),
    url: cleanUrl(data.author?.url),
    page: cleanUrl(data.page ?? data.pages),
    mcp: cleanUrl(data.mcp),
    license: clean(data.license) ?? null,
    updated: clean(data.updated) ?? null,
    claims,
  };
}

async function loadSite(entry) {
  const wellKnownUrl = new URL(entry.wellKnown);
  const wk = await fetchJson(entry.wellKnown, MAX_WELL_KNOWN_BYTES);
  const thoughtUrl = new URL(String(wk.thought ?? ""), wellKnownUrl);
  // 別のホストの thought.json を指す well-known は、そのサイトの本人のものと言えないので読まない
  if (thoughtUrl.host !== wellKnownUrl.host) throw new Error("thought.json must be on the same host as the well-known file");
  return normalizeThought(await fetchJson(thoughtUrl.href, MAX_THOUGHT_BYTES), wellKnownUrl.host);
}

let cache = { at: 0, sites: new Map(), errors: {} };
let inflight = null;

async function refresh() {
  const entries = registeredSites();
  const results = await Promise.allSettled(entries.map(loadSite));
  const sites = new Map();
  const errors = {};
  results.forEach((r, i) => {
    const host = new URL(entries[i].wellKnown).host;
    if (r.status === "fulfilled") sites.set(host, r.value);
    else {
      errors[host] = String(r.reason?.message ?? r.reason).slice(0, 200);
      if (cache.sites.has(host)) sites.set(host, cache.sites.get(host));
    }
  });
  cache = { at: Date.now(), sites, errors };
  return cache;
}

/** 束ねたサイトの一覧。古くなっていれば取り直す (同時の取り直しは 1 本にまとめる) */
export async function loadRegistry() {
  if (Date.now() - cache.at < TTL_MS && cache.sites.size > 0) return cache;
  inflight ??= refresh().finally(() => {
    inflight = null;
  });
  return inflight;
}
