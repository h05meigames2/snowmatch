// SnowMatch API — Netlify Function (v2 format).
// Storage: Netlify Blobs, store "snowmatch", key "scores":
//   [{ name, moves, seconds }, ...] kept sorted, capped at MAX_STORED entries.
// Ranking: fewest moves first, then fastest time.
//
// Test seam: the blob-store factory is indirected through `storeFactory`;
// tests call __setStoreFactory() to inject an in-memory store. The pure
// helpers (sortScores / validateScore / rankOf) are exported for unit tests.

let storeFactory = async (name) => {
  const { getStore } = await import("@netlify/blobs");
  return getStore(name);
};

export function __setStoreFactory(fn) {
  storeFactory = fn;
}

const STORE_NAME = "snowmatch";
const SCORES_KEY = "scores";
const MAX_STORED = 100;
const TOP_N = 10;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

// Extract the /api/... path regardless of whether the request reached the
// function via the /api/* redirect (/.netlify/functions/api/...) or directly.
function apiPath(pathname) {
  const i = pathname.indexOf("/api");
  return i >= 0 ? pathname.slice(i) : pathname;
}

// ---------- pure logic (unit-testable) ----------

// Fewest moves wins; ties broken by fastest time. Returns a new array.
export function sortScores(scores) {
  return [...scores].sort((a, b) => a.moves - b.moves || a.seconds - b.seconds);
}

// 1-based rank of `entry` inside the top-N list, or null when it doesn't make it.
export function rankOf(sortedScores, entry, topN = TOP_N) {
  const idx = sortedScores.indexOf(entry);
  return idx >= 0 && idx < topN ? idx + 1 : null;
}

// Sanity checks: a perfect game needs at least 8 moves (8 pairs) and no real
// game finishes in under 5 seconds. Returns the cleaned score or null.
export function validateScore(body) {
  if (!body || typeof body !== "object") return null;
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < 1 || name.length > 20) return null;
  const moves = Number(body.moves);
  const seconds = Number(body.seconds);
  if (!Number.isInteger(moves) || moves < 8 || moves > 10000) return null;
  if (!Number.isFinite(seconds) || seconds < 5 || seconds > 86400) return null;
  return { name, moves, seconds: Math.round(seconds) };
}

export function publicScore(s) {
  return { name: s.name, moves: s.moves, seconds: s.seconds };
}

// ---------- handlers ----------

async function loadScores(store) {
  const data = await store.get(SCORES_KEY, { type: "json" });
  return Array.isArray(data) ? data : [];
}

async function getScores(store) {
  const scores = sortScores(await loadScores(store));
  return json({ scores: scores.slice(0, TOP_N).map(publicScore) });
}

async function postScore(store, req) {
  let body = null;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  const entry = validateScore(body);
  if (entry === null) {
    return json(
      { error: "Invalid score: name 1–20 chars, moves ≥ 8, time ≥ 5 seconds" },
      400
    );
  }
  const scores = await loadScores(store);
  scores.push(entry);
  const sorted = sortScores(scores);
  const rank = rankOf(sorted, entry);
  await store.setJSON(SCORES_KEY, sorted.slice(0, MAX_STORED).map(publicScore));
  return json({ rank });
}

export function makeHandler() {
  return async (req) => {
    try {
      const url = new URL(req.url);
      const path = apiPath(url.pathname);
      if (path !== "/api/scores") return json({ error: "Not found" }, 404);
      const store = await storeFactory(STORE_NAME);
      if (req.method === "GET") return getScores(store);
      if (req.method === "POST") return postScore(store, req);
      return json({ error: "Method not allowed" }, 405);
    } catch (err) {
      console.error("snowmatch api error:", err);
      return json({ error: "Server error" }, 500);
    }
  };
}

export default makeHandler();
