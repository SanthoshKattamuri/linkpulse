import assert from "node:assert/strict";

const BASE = process.env.API_BASE_URL || "http://localhost:4000";
const stamp = Date.now();
const email = `e2e_${stamp}@example.com`;
const username = `e2e_${stamp}`.slice(0, 28);
const password = "StrongPassword123!";
const alias = `go-${stamp}`.slice(0, 20);
const secretAlias = `sec-${stamp}`.slice(0, 20);

async function req(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    redirect: "manual",
    ...opts,
  });
  return res;
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  let token = "";
  let linkId = "";
  let secretLinkId = "";

  try {
    // 1. Health check
    const healthRes = await req("/health");
    const health = await healthRes.json();
    assert.equal(healthRes.status, 200, `Health failed: ${JSON.stringify(health)}`);
    assert.equal(health.postgres, "up");
    assert.equal(health.redis, "up");
    console.log("PASS 1/11 health check", health);

    // 2. Register
    const regRes = await req("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, username, password, displayName: "E2E Tester" }),
    });
    assert.equal(regRes.status, 201, `Register failed: ${await regRes.clone().text()}`);
    const regData = await regRes.json();
    assert.ok(regData.token);
    console.log("PASS 2/11 register");

    // 3. Login + /me
    const loginRes = await req("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(loginRes.status, 200);
    token = (await loginRes.json()).token;
    const authHeaders = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    };

    const meRes = await req("/api/auth/me", { headers: authHeaders });
    assert.equal(meRes.status, 200);
    assert.equal((await meRes.json()).user.username, username);
    console.log("PASS 3/11 login & /api/auth/me");

    // 4. Reject invalid URL scheme & reserved alias
    const badUrl = await req("/api/links", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ targetUrl: "javascript:alert(1)" }),
    });
    assert.equal(badUrl.status, 400);

    const reserved = await req("/api/links", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ targetUrl: "https://example.com", customAlias: "admin" }),
    });
    assert.equal(reserved.status, 400);
    console.log("PASS 4/11 URL scheme & reserved alias guards");

    // 5. Create normal link (custom alias) & verify immediate cache warm
    const createRes = await req("/api/links", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        targetUrl: "https://example.com/e2e-target",
        title: "E2E Portfolio Link",
        customAlias: alias,
        showInBio: true,
      }),
    });
    assert.equal(createRes.status, 201, `Create failed: ${await createRes.clone().text()}`);
    linkId = (await createRes.json()).link.id;

    // 6. Redirect returns 302 + X-Cache: HIT
    const r1 = await req(`/${alias}`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0.0.0 Safari/537.36",
        Referer: "https://www.github.com/santhosh/linkpulse",
      },
    });
    assert.equal(r1.status, 302);
    assert.equal(r1.headers.get("location"), "https://example.com/e2e-target");
    assert.equal(r1.headers.get("x-cache"), "HIT");

    // Fire a second hit with mobile UA
    const r2 = await req(`/${alias}`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile Safari/604.1",
      },
    });
    assert.equal(r2.status, 302);
    console.log("PASS 5/11 create link & warm Redis 302 HIT");

    // 7. Negative caching on unknown code
    const miss1 = await req(`/missing-${stamp}`);
    assert.equal(miss1.status, 404);
    const miss2 = await req(`/missing-${stamp}`);
    assert.equal(miss2.status, 404);
    console.log("PASS 6/11 404 negative cache");

    // 8. Wait for Redis Streams click worker to batch-flush into Postgres
    await sleep(3000);
    const analyticsRes = await req(`/api/links/${linkId}/analytics?days=7`, {
      headers: authHeaders,
    });
    assert.equal(analyticsRes.status, 200);
    const analytics = await analyticsRes.json();
    assert.equal(analytics.summary.totalClicks, 2, `Expected 2 clicks, got ${analytics.summary.totalClicks}`);
    assert.equal(analytics.summary.periodClicks, 2);
    assert.ok(analytics.devices.some((d) => d.name === "desktop"));
    assert.ok(analytics.devices.some((d) => d.name === "mobile"));
    assert.ok(analytics.referrers.some((r) => r.name === "github.com"));
    console.log("PASS 7/11 async Redis Streams worker + analytics", analytics.summary);

    // 9. QR code SVG + Bio page
    const qrRes = await req(`/api/links/${linkId}/qr`, { headers: authHeaders });
    assert.equal(qrRes.status, 200);
    assert.ok((qrRes.headers.get("content-type") || "").includes("image/svg+xml"));
    assert.ok((await qrRes.text()).includes("<svg"));

    const bioRes = await req(`/api/bio/${username}`);
    assert.equal(bioRes.status, 200);
    const bio = await bioRes.json();
    assert.equal(bio.profile.links.length, 1);
    assert.equal(bio.profile.links[0].shortCode, alias);
    console.log("PASS 8/11 QR SVG & Link-in-Bio API");

    // 10. Password-protected link flow
    const secCreate = await req("/api/links", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        targetUrl: "https://example.com/secret-doc",
        customAlias: secretAlias,
        password: "open-sesame",
        showInBio: false,
      }),
    });
    assert.equal(secCreate.status, 201);
    secretLinkId = (await secCreate.json()).link.id;

    const secRedir = await req(`/${secretAlias}`);
    assert.equal(secRedir.status, 302);
    assert.ok((secRedir.headers.get("location") || "").includes(`/unlock/${secretAlias}`));

    const wrongPw = await req(`/${secretAlias}/unlock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "wrong" }),
    });
    assert.equal(wrongPw.status, 401);

    const rightPw = await req(`/${secretAlias}/unlock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "open-sesame" }),
    });
    assert.equal(rightPw.status, 200);
    assert.equal((await rightPw.json()).targetUrl, "https://example.com/secret-doc");
    console.log("PASS 9/11 password-protected link unlock flow");

    // 11. Pause invalidates cache -> 410; invalid ID -> 400
    const badId = await req("/api/links/notanid/analytics", { headers: authHeaders });
    assert.equal(badId.status, 400);

    const pauseRes = await req(`/api/links/${linkId}`, {
      method: "PATCH",
      headers: authHeaders,
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(pauseRes.status, 200);

    const pausedRedir = await req(`/${alias}`);
    assert.equal(pausedRedir.status, 410);
    console.log("PASS 10/11 pause cache invalidation (410) & invalid ID guard (400)");

    // Cleanup test links (no Content-Type header on bodyless DELETE)
    const authOnly = { Authorization: `Bearer ${token}` };
    if (linkId) {
      const del1 = await req(`/api/links/${linkId}`, { method: "DELETE", headers: authOnly });
      assert.equal(del1.status, 204, `Delete link1 failed: ${del1.status}`);
      linkId = "";
    }
    if (secretLinkId) {
      const del2 = await req(`/api/links/${secretLinkId}`, { method: "DELETE", headers: authOnly });
      assert.equal(del2.status, 204, `Delete link2 failed: ${del2.status}`);
      secretLinkId = "";
    }
    const afterDel = await req(`/${alias}`);
    assert.equal(afterDel.status, 404);
    console.log("PASS 11/11 delete cache invalidation (404)");

    console.log("\nALL E2E TESTS PASSED!");
  } finally {
    // Best-effort cleanup if something threw mid-run
    if (token) {
      const h = { Authorization: `Bearer ${token}` };
      if (linkId) await req(`/api/links/${linkId}`, { method: "DELETE", headers: h }).catch(() => {});
      if (secretLinkId) await req(`/api/links/${secretLinkId}`, { method: "DELETE", headers: h }).catch(() => {});
    }
  }
}

main().catch((err) => {
  console.error("E2E FAILED:", err);
  process.exit(1);
});
