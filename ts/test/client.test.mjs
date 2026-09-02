// R7 — TypeScript/JS SDK contract tests (node --test). Spec: raposa/docs/specs/R7-sdk.md
import test from "node:test";
import assert from "node:assert/strict";
import { Raposa, Denied, TimedOut, ApiError } from "../dist/index.js";

function fakeFetch(opts = {}) {
  const state = { calls: [], reads: 0, statusAfter: opts.statusAfter ?? 1, final: opts.final ?? "approved",
                  failWith: opts.failWith ?? null, rateLimitOnce: opts.rateLimitOnce ?? false };
  const fetch = async (url, init = {}) => {
    state.calls.push({ url: String(url), method: init.method || "GET", headers: init.headers || {}, body: init.body });
    const json = (status, obj, headers = {}) => new Response(JSON.stringify(obj), { status, headers });
    if (state.rateLimitOnce) { state.rateLimitOnce = false; return json(429, { detail: "slow" }, { "Retry-After": "0" }); }
    if (state.failWith) return json(state.failWith[0], { detail: state.failWith[1] });
    const u = String(url);
    if ((init.method || "GET") === "POST" && u.endsWith("/v1/approvals")) return json(200, { id: "ap-9", status: "pending" });
    if (u.endsWith("/v1/approvals/ap-9")) {
      state.reads += 1;
      const done = state.reads >= state.statusAfter;
      return json(200, { id: "ap-9", status: done ? state.final : "pending", decided_by: done ? "approver:anna" : "",
                         decided_at: done ? "2026-09-03T00:00:00.000000Z" : null, decision_comment: done ? "fine" : null });
    }
    if (u.endsWith("/v1/me")) return json(200, { name: "acme", plan: "sandbox" });
    return json(404, { detail: "no" });
  };
  return { fetch, state };
}

const mk = (state) => new Raposa({ apiKey: "k-test", baseUrl: "https://api.test", pollMs: 0, fetch: state.fetch });

test("guard returns only when approved", async () => {
  const f = fakeFetch({ statusAfter: 3 });
  const d = await mk(f).guard({ action: "refund", context: "order 42", risk: "high", requestedBy: "agent", waitSec: 30 });
  assert.equal(d.status, "approved"); assert.equal(d.decided_by, "approver:anna"); assert.equal(f.state.reads, 3);
  assert.equal(f.state.calls[0].headers.Authorization, "Bearer k-test");
});

for (const final of ["rejected", "expired"]) {
  test(`guard throws Denied on ${final}`, async () => {
    const f = fakeFetch({ final });
    await assert.rejects(mk(f).guard({ action: "r", context: "x", risk: "low", requestedBy: "a" }),
      (e) => e instanceof Denied && e.status === final && e.decidedBy === "approver:anna");
  });
}

test("guard times out instead of pretending", async () => {
  const f = fakeFetch({ statusAfter: 1e6 });
  await assert.rejects(mk(f).guard({ action: "r", context: "x", risk: "low", requestedBy: "a", waitSec: 0 }),
    (e) => e instanceof TimedOut && e.approvalId === "ap-9");
});

test("api errors carry status and detail", async () => {
  const f = fakeFetch({ failWith: [401, "bad key"] });
  await assert.rejects(mk(f).create({ action: "x", context: "y", risk: "low", requestedBy: "a" }),
    (e) => e instanceof ApiError && e.status === 401 && /bad key/.test(e.message));
});

test("429 is retried once", async () => {
  const f = fakeFetch({ rateLimitOnce: true });
  const out = await mk(f).create({ action: "x", context: "y", risk: "low", requestedBy: "a" });
  assert.equal(out.id, "ap-9"); assert.equal(f.state.calls.length, 2);
});

test("bad risk never hits the api", async () => {
  const f = fakeFetch();
  await assert.rejects(mk(f).create({ action: "x", context: "y", risk: "critical", requestedBy: "a" }), /risk/);
  assert.equal(f.state.calls.length, 0);
});

test("key from env and never in string form", async () => {
  process.env.RAPOSA_API_KEY = "env-secret";
  const f = fakeFetch();
  const g = new Raposa({ baseUrl: "https://api.test", fetch: f.fetch });
  assert.ok(!String(g).includes("env-secret") && !JSON.stringify(g).includes("env-secret"));
  await g.me();
  assert.equal(f.state.calls.at(-1).headers.Authorization, "Bearer env-secret");
  delete process.env.RAPOSA_API_KEY;
});

test("missing key is a clear error", () => {
  delete process.env.RAPOSA_API_KEY;
  assert.throws(() => new Raposa({}), /RAPOSA_API_KEY/);
});
