import { describe, expect, test } from "bun:test";
import {
  isHostnameInSiteList,
  normalizeSiteDomain,
  normalizeSiteRuleList,
  resolveSiteAutoTranslate,
} from "../extension/core/site-rules.js";

describe("site auto-translate rule helpers", () => {
  test("normalizes domains from URLs, hosts with ports, www prefixes, and wildcards", () => {
    expect(
      normalizeSiteDomain("  https://Docs.Docker.com/en/latest?x=1  "),
    ).toBe("docs.docker.com");
    expect(normalizeSiteDomain("docker.com:443")).toBe("docker.com");
    expect(normalizeSiteDomain("www.example.com")).toBe("example.com");
    expect(normalizeSiteDomain("*.example.com")).toBe("example.com");
    expect(normalizeSiteDomain("LOCALHOST")).toBe("localhost");
    expect(normalizeSiteDomain("http://127.0.0.1:8080/v1")).toBe("127.0.0.1");
    expect(normalizeSiteDomain("http://[::1]:8080/")).toBe("[::1]");
    expect(normalizeSiteDomain("docs.example.com.")).toBe("docs.example.com");
  });

  test("rejects empty, malformed, or unsupported inputs", () => {
    for (const bad of [
      "",
      "   ",
      "https://",
      "hello world",
      "exa_mple.com",
      "https://example.com:bad-port",
      "ftp://example.com",
      "javascript:alert(1)",
    ]) {
      expect(normalizeSiteDomain(bad), bad).toBe("");
    }
  });

  test("normalizes rule lists with deduplication and invalid-entry filtering", () => {
    expect(
      normalizeSiteRuleList([
        "www.Docker.com",
        "https://docs.docker.com/path",
        "docker.com",
        "bad domain",
        "",
        null,
        "docs.docker.com",
      ]),
    ).toEqual(["docker.com", "docs.docker.com"]);
    expect(normalizeSiteRuleList(undefined)).toEqual([]);
    expect(normalizeSiteRuleList("docker.com")).toEqual([]);
  });

  test("matches exact hosts and subdomains without suffix collisions", () => {
    expect(isHostnameInSiteList("docs.docker.com", ["docker.com"])).toBe(true);
    expect(isHostnameInSiteList("docker.com", ["docker.com"])).toBe(true);
    expect(isHostnameInSiteList("www.example.com", ["example.com"])).toBe(true);
    expect(
      isHostnameInSiteList("api.docs.docker.com", ["docs.docker.com"]),
    ).toBe(true);
    expect(isHostnameInSiteList("www.docker.com", ["docs.docker.com"])).toBe(
      false,
    );
    expect(isHostnameInSiteList("evil-docker.com", ["docker.com"])).toBe(false);
    expect(isHostnameInSiteList("docker.com.evil.com", ["docker.com"])).toBe(
      false,
    );
    expect(isHostnameInSiteList("", ["docker.com"])).toBe(false);
  });

  test("blocklist wins over allowlist and unrelated hosts stay off", () => {
    expect(
      resolveSiteAutoTranslate("docs.example.com", {
        allow: ["example.com"],
        block: [],
      }),
    ).toBe(true);
    expect(
      resolveSiteAutoTranslate("docs.example.com", {
        allow: ["example.com"],
        block: ["docs.example.com"],
      }),
    ).toBe(false);
    expect(
      resolveSiteAutoTranslate("example.com", {
        allow: ["example.com"],
        block: ["docs.example.com"],
      }),
    ).toBe(true);
    expect(
      resolveSiteAutoTranslate("other.org", {
        allow: ["example.com"],
        block: ["other.com"],
      }),
    ).toBe(false);
    expect(
      resolveSiteAutoTranslate("about:blank", {
        allow: ["example.com"],
        block: [],
      }),
    ).toBe(false);
  });
});
