import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUsers, hasDb } from "./helpers";
import { SEED_DATE, seedUser } from "./export-api-seed";

vi.mock("server-only", () => ({}));
// connection() only works inside a Next request; the handler is called directly here.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));
if (!hasDb) console.warn("[integration] Skipping API tests: DATABASE_URL is not set.");

type Handler = (r: Request) => Promise<Response>;

describe.skipIf(!hasDb)("read-only API v1", () => {
  let t: Awaited<ReturnType<typeof createTestUsers>>;
  let api: typeof import("@/modules/api-access");
  let A: { userId: string; tz: string };
  let B: { userId: string; tz: string };
  let seedA: Awaited<ReturnType<typeof seedUser>>;
  let seedB: Awaited<ReturnType<typeof seedUser>>;
  let tokenA: { id: string; secret: string };
  let tokenB: { id: string; secret: string };
  const routes: Record<string, Handler> = {};

  const call = (path: string, secret: string | null, headers: Record<string, string> = {}) => {
    const route = path.split("?")[0]!.replace("/api/v1/health/", "");
    return routes[route]!(new Request(`http://localhost${path}`, { headers: { ...(secret ? { Authorization: `Bearer ${secret}` } : {}), ...headers } }));
  };
  const mk = async (name: string, scopes: string[], ctx = A, expiresInDays: number | null = null) =>
    api.createToken(ctx, { name, scopes: scopes as never, expiresInDays }).then((c) => ({ id: c.token.id, secret: c.secret }));

  const D = SEED_DATE;
  const WEEK = "2026-11-09"; // Monday of the week that contains D
  const URLS = [
    `/api/v1/health/summary?from=${D}&to=${D}`,
    `/api/v1/health/daily?date=${D}`,
    `/api/v1/health/training?from=${D}&to=${D}`,
    `/api/v1/health/nutrition?from=${D}&to=${D}`,
    `/api/v1/health/measurements?from=${D}&to=2026-11-11`,
    `/api/v1/health/weekly-report?week=${WEEK}`,
  ];

  beforeAll(async () => {
    t = await createTestUsers(2);
    api = await import("@/modules/api-access");
    for (const r of ["summary", "daily", "training", "nutrition", "measurements", "weekly-report"]) {
      routes[r] = (await import(`@/app/api/v1/health/${r}/route`)).GET;
    }
    A = t.ctx(t.ids[0]);
    B = t.ctx(t.ids[1]);
    seedA = await seedUser(t.db, A.userId, "alpha");
    seedB = await seedUser(t.db, B.userId, "beta");
    tokenA = await mk("all", [...api.API_SCOPES]);
    tokenB = await mk("all", [...api.API_SCOPES], B);
  });
  afterAll(async () => {
    api?.setRateLimitConfig(null);
    await t?.cleanup();
  });

  it("stores only a SHA-256 of the token and never returns it again", async () => {
    expect(tokenA.secret).toMatch(/^pulse_pat_[A-Za-z0-9_-]{43}$/);
    const row = await t.db.apiToken.findUniqueOrThrow({ where: { id: tokenA.id } });
    expect(row.tokenHash).toBe(createHash("sha256").update(tokenA.secret).digest("hex"));
    expect(row.prefix).toBe(tokenA.secret.slice(0, 12));
    expect(JSON.stringify(row)).not.toContain(tokenA.secret);
    const listed = await api.listTokens(A);
    expect(JSON.stringify(listed)).not.toContain(tokenA.secret);
    expect(JSON.stringify(listed)).not.toContain(row.tokenHash);
    expect(listed.find((x) => x.id === tokenA.id)).toMatchObject({ status: "active", scopes: [...api.API_SCOPES] });
  });

  it("answers every endpoint with the caller's data, no-store and rate limit headers", async () => {
    const [summary, daily, training, nutrition, measurements, report] = await Promise.all(URLS.map((u) => call(u, tokenA.secret)));
    for (const res of [summary, daily, training, nutrition, measurements, report]) {
      expect(res!.status).toBe(200);
      expect(res!.headers.get("cache-control")).toBe("no-store");
      expect(res!.headers.get("x-ratelimit-limit")).toBe("60");
      expect(Number(res!.headers.get("x-ratelimit-remaining"))).toBeLessThan(60);
      expect(Number(res!.headers.get("x-ratelimit-reset"))).toBeGreaterThan(Date.now() / 1000 - 1);
    }
    const s = await summary!.json();
    expect(s).toMatchObject({ timezone: "Asia/Kolkata", range: { from: D, to: D, days: 1 } });
    expect(s.units.weight).toBe("kg");
    expect(s.days[0]).toMatchObject({ date: D, computed: true, steps: 9000, waterMl: 500 });

    const d = await daily!.json();
    expect(d.date).toBe(D);
    expect(d.water.totalMl).toBe(500);
    expect(d.sleep.id).toBe(seedA.ids.sleep_logs);
    expect(d.checkIn.id).toBe(seedA.ids.daily_check_ins);
    expect(d.steps.steps).toBe(9000);
    expect(d.pain.map((p: { id: string }) => p.id)).toEqual([seedA.ids.pain_logs]);
    expect(d.training.map((x: { id: string }) => x.id)).toEqual([seedA.ids.training_sessions]);
    expect(d.training[0].exercises[0].sets[0]).toMatchObject({ id: seedA.ids.exercise_sets, reps: 8, weightKg: 60 });
    expect(d.activities.items.map((a: { id: string }) => a.id)).toEqual([seedA.ids.planned_activities]);
    expect(d.nutrition.meals[0].entries[0].name).toBe("Dal alpha");

    const tr = await training!.json();
    expect(tr.sessions[0]).toMatchObject({ id: seedA.ids.training_sessions, volumeKg: 480 });
    expect(tr.personalRecords.map((p: { id: string }) => p.id)).toEqual([seedA.ids.personal_records]);

    const n = await nutrition!.json();
    expect(n.days[0]).toMatchObject({ date: D, kcal: 400, proteinG: 22 });
    expect(n.meals[0]).toMatchObject({ id: seedA.ids.meals, totals: { kcal: 400 } });

    const m = await measurements!.json();
    expect(m.latest.metrics[0]).toMatchObject({ type: "weight", value: 80.4, localDate: "2026-11-11" });
    expect(m.latest.measurements[0]).toMatchObject({ site: "waist_navel", valueCm: 88.5 });
    expect(m.series.metrics[0].points).toHaveLength(1);

    const r = await report!.json();
    expect(r.week).toEqual({ start: WEEK, end: "2026-11-15" });
    expect(r.report).toMatchObject({ kind: "week", key: WEEK });
  });

  it("never returns another user's data, whichever token asks", async () => {
    for (const url of URLS) {
      const text = await (await call(url, tokenB.secret)).text();
      for (const id of seedA.all) expect(text, `${url} leaked ${id}`).not.toContain(id);
      expect(text).not.toContain("alpha");
      expect(text).not.toContain(A.userId);
      const mine = await (await call(url, tokenA.secret)).text();
      for (const id of seedB.all) expect(mine, `${url} leaked ${id}`).not.toContain(id);
      expect(mine).not.toContain("beta");
    }
    // B sees B's own rows.
    expect(await (await call(`/api/v1/health/daily?date=${D}`, tokenB.secret)).text()).toContain(seedB.ids.sleep_logs);
  });

  it("answers errors in one JSON shape and does not say why a token is refused", async () => {
    const url = `/api/v1/health/daily?date=${D}`;
    const none = await call(url, null);
    const junk = await call(url, "pulse_pat_" + "x".repeat(43));
    const wrong = await call(url, "not-a-token");
    for (const res of [none, junk, wrong]) {
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toContain("Bearer");
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    expect(await none.json()).toEqual({ error: { code: "invalid_token", message: "Invalid token." } });
    expect(await junk.json()).toEqual({ error: { code: "invalid_token", message: "Invalid token." } });

    const bad = await call(`/api/v1/health/summary?from=2026-02-30&to=${D}`, tokenA.secret);
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.code).toBe("invalid_request");
    expect((await call(`/api/v1/health/summary?from=2024-01-01&to=${D}`, tokenA.secret)).status).toBe(400);
    expect((await call(`/api/v1/health/daily`, tokenA.secret)).status).toBe(400);
    const future = await call(`/api/v1/health/weekly-report?week=2099-01-05`, tokenA.secret);
    expect(future.status).toBe(404);
    expect((await future.json()).error.code).toBe("not_found");
  });

  it("enforces scopes", async () => {
    const narrow = await mk("summary only", ["read:summary"]);
    expect((await call(`/api/v1/health/summary?from=${D}&to=${D}`, narrow.secret)).status).toBe(200);
    const denied = await call(`/api/v1/health/daily?date=${D}`, narrow.secret);
    expect(denied.status).toBe(403);
    expect((await denied.json()).error.code).toBe("insufficient_scope");
    for (const u of URLS.slice(2)) expect((await call(u, narrow.secret)).status).toBe(403);
  });

  it("refuses revoked and expired tokens, with the same answer as an unknown one", async () => {
    const tok = await mk("short lived", ["read:daily"]);
    const url = `/api/v1/health/daily?date=${D}`;
    expect((await call(url, tok.secret)).status).toBe(200);
    await api.revokeToken(A, { id: tok.id });
    const revoked = await call(url, tok.secret);
    expect(revoked.status).toBe(401);
    expect(await revoked.json()).toEqual({ error: { code: "invalid_token", message: "Invalid token." } });

    const expiring = await mk("expiring", ["read:daily"], A, 30);
    expect((await call(url, expiring.secret)).status).toBe(200);
    await t.db.apiToken.update({ where: { id: expiring.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await call(url, expiring.secret)).status).toBe(401);
    expect((await api.listTokens(A)).find((x) => x.id === expiring.id)?.status).toBe("expired");
  });

  it("rotates: the new token works, the old one stops, and everything is audited without secrets", async () => {
    const old = await mk("rotating", ["read:daily"]);
    const url = `/api/v1/health/daily?date=${D}`;
    const rotated = await api.rotateToken(A, { id: old.id });
    expect(rotated.secret).not.toBe(old.secret);
    expect(rotated.token).toMatchObject({ name: "rotating", scopes: ["read:daily"], rotatedFromId: old.id, status: "active" });
    expect((await call(url, old.secret)).status).toBe(401);
    expect((await call(url, rotated.secret)).status).toBe(200);
    await expect(api.rotateToken(A, { id: old.id })).rejects.toThrow(); // already revoked
    await expect(api.revokeToken(B, { id: rotated.token.id })).rejects.toThrow(); // not B's

    const audit = await t.db.auditLog.findMany({ where: { userId: A.userId, entity: "api_token" } });
    const actions = audit.map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["token_create", "token_revoke", "token_rotate"]));
    const dump = JSON.stringify(audit);
    expect(dump).not.toContain(old.secret);
    expect(dump).not.toContain(rotated.secret);
    expect(dump).not.toMatch(/token_?hash/i);
  });

  it("limits requests per token with a fixed window and answers 429 with Retry-After", async () => {
    const limited = await mk("limited", ["read:daily"]);
    const bystander = await mk("bystander", ["read:daily"]);
    api.setRateLimitConfig({ perMinute: 3, perDay: 1000 });
    try {
      const statuses: number[] = [];
      let blocked: Response | null = null;
      // A minute boundary may fall inside the loop and restart the count, so allow a few more requests.
      for (let i = 0; i < 9 && !blocked; i++) {
        const res = await call(`/api/v1/health/daily?date=${D}`, limited.secret);
        statuses.push(res.status);
        if (res.status === 429) blocked = res;
      }
      expect(blocked, `statuses ${statuses}`).not.toBeNull();
      expect(statuses.slice(0, 3)).toEqual(expect.arrayContaining([200]));
      expect(blocked!.headers.get("x-ratelimit-limit")).toBe("3");
      expect(blocked!.headers.get("x-ratelimit-remaining")).toBe("0");
      expect(Number(blocked!.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);
      expect(Number(blocked!.headers.get("retry-after"))).toBeLessThanOrEqual(60);
      expect((await blocked!.json()).error.code).toBe("rate_limited");
      // Another token is unaffected.
      expect((await call(`/api/v1/health/daily?date=${D}`, bystander.secret)).status).toBe(200);
    } finally {
      api.setRateLimitConfig(null);
    }
  });

  it("logs every call without the raw IP, and records use at most once a minute", async () => {
    const tok = await mk("logged", ["read:daily"]);
    const ip = "203.0.113.77";
    await call(`/api/v1/health/daily?date=${D}`, tok.secret, { "x-forwarded-for": `${ip}, 10.0.0.1` });
    const first = (await t.db.apiToken.findUniqueOrThrow({ where: { id: tok.id } })).lastUsedAt;
    expect(first).not.toBeNull();
    await call(`/api/v1/health/summary?from=${D}&to=${D}`, tok.secret); // 403, still logged
    expect((await t.db.apiToken.findUniqueOrThrow({ where: { id: tok.id } })).lastUsedAt?.getTime()).toBe(first!.getTime());

    const logs = await t.db.apiAccessLog.findMany({ where: { tokenId: tok.id }, orderBy: { at: "asc" } });
    expect(logs.map((l) => [l.route, l.status])).toEqual([
      ["/api/v1/health/daily", 200],
      ["/api/v1/health/summary", 403],
    ]);
    expect(logs[0]!.userId).toBe(A.userId);
    expect(JSON.stringify(logs)).not.toContain(ip);
    if (process.env.CRON_SECRET) expect(logs[0]!.ipHash).toMatch(/^[0-9a-f]{64}$/);
    else expect(logs[0]!.ipHash).toBeNull();
  });

  it("purges access logs older than 90 days", async () => {
    const tok = await mk("purge", ["read:daily"]);
    await t.db.apiAccessLog.createMany({
      data: [
        { userId: A.userId, tokenId: tok.id, route: "/old", status: 200, at: new Date(Date.now() - 100 * 86_400_000) },
        { userId: A.userId, tokenId: tok.id, route: "/new", status: 200, at: new Date(Date.now() - 10 * 86_400_000) },
      ],
    });
    await api.purgeOldAccessLogs();
    expect((await t.db.apiAccessLog.findMany({ where: { tokenId: tok.id } })).map((l) => l.route)).toEqual(["/new"]);
  });

  it("limits how many active tokens a user can hold", async () => {
    const C = (await createTestUsers(1));
    try {
      const ctx = C.ctx(C.ids[0]);
      for (let i = 0; i < api.MAX_ACTIVE_TOKENS; i++) await api.createToken(ctx, { name: `t${i}`, scopes: ["read:daily"] });
      await expect(api.createToken(ctx, { name: "one too many", scopes: ["read:daily"] })).rejects.toThrow();
    } finally {
      await C.cleanup();
    }
  });

  it("serves the OpenAPI document publicly, without any data", async () => {
    const { GET } = await import("@/app/api/v1/openapi.json/route");
    const res = await GET(new Request("http://localhost/api/v1/openapi.json"));
    expect(res.status).toBe(200);
    const doc = await res.json();
    expect(doc.openapi).toBe("3.1.0");
    expect(Object.keys(doc.paths)).toHaveLength(6);
    expect(JSON.stringify(doc)).not.toContain(A.userId);
  });
});
