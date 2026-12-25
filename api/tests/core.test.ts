import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decodeBase62, encodeBase62 } from "../src/lib/base62.js";
import { parseUserAgent } from "../src/lib/ua.js";
import { hashIp, normalizeReferrer, validateTargetUrl } from "../src/lib/url.js";

describe("base62", () => {
  it("encodes and decodes round-trip values", () => {
    for (const n of [0, 1, 61, 62, 1000, 1_000_000, 56_800_235_583]) {
      assert.equal(decodeBase62(encodeBase62(n)), BigInt(n));
    }
  });

  it("rejects negative numbers", () => {
    assert.throws(() => encodeBase62(-5));
  });
});

describe("url helpers", () => {
  it("accepts http and https URLs", () => {
    assert.equal(validateTargetUrl("https://example.com/path?a=1").ok, true);
    assert.equal(validateTargetUrl("http://localhost:3000").ok, true);
  });

  it("blocks dangerous schemes", () => {
    assert.equal(validateTargetUrl("javascript:alert(1)").ok, false);
    assert.equal(validateTargetUrl("data:text/html,hi").ok, false);
    assert.equal(validateTargetUrl("not-a-url").ok, false);
  });

  it("normalizes referrers and hashes IPs deterministically", () => {
    assert.equal(normalizeReferrer("https://www.github.com/user/repo"), "github.com");
    assert.equal(normalizeReferrer(undefined), "direct");
    assert.equal(hashIp("1.2.3.4", "s1").length, 64);
    assert.notEqual(hashIp("1.2.3.4", "s1"), hashIp("1.2.3.4", "s2"));
  });
});

describe("user-agent parser", () => {
  it("detects desktop Chrome on Windows", () => {
    const parsed = parseUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36"
    );
    assert.equal(parsed.device, "desktop");
    assert.equal(parsed.browser, "Chrome");
    assert.equal(parsed.os, "Windows");
    assert.equal(parsed.isBot, false);
  });

  it("detects bots and k6", () => {
    assert.equal(parseUserAgent("k6/0.50.0").isBot, true);
    assert.equal(parseUserAgent("curl/8.0.0").device, "bot");
  });
});
