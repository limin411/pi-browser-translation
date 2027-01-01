import { describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import path from "node:path";
import {
  buildAmoEndpointUrls,
  createAmoJwtToken,
  parsePublishAmoArgs,
  publishAmoAddon,
} from "../scripts/publish-amo.ts";

describe("Mozilla AMO API v5 publisher script", () => {
  test("buildAmoEndpointUrls builds encoded v5 endpoints for email-shaped and UUID Gecko IDs", () => {
    const urls = buildAmoEndpointUrls(
      "pi-browser-translation@limin411.github.io",
    );
    expect(urls.addonUrl).toBe(
      "https://addons.mozilla.org/api/v5/addons/addon/pi-browser-translation%40limin411.github.io/",
    );
    expect(urls.uploadCreateUrl).toBe(
      "https://addons.mozilla.org/api/v5/addons/upload/",
    );
    expect(urls.uploadDetailUrl("abc-123-def")).toBe(
      "https://addons.mozilla.org/api/v5/addons/upload/abc-123-def/?full_check=true&addon=pi-browser-translation%40limin411.github.io",
    );
    expect(urls.versionsUrl).toBe(
      "https://addons.mozilla.org/api/v5/addons/addon/pi-browser-translation%40limin411.github.io/versions/",
    );
    expect(urls.versionDetailUrl(424242)).toBe(
      "https://addons.mozilla.org/api/v5/addons/addon/pi-browser-translation%40limin411.github.io/versions/424242/",
    );

    const uuidUrls = buildAmoEndpointUrls(
      "{12345678-1234-1234-1234-1234567890ab}",
    );
    expect(uuidUrls.addonUrl).toContain(
      "%7B12345678-1234-1234-1234-1234567890ab%7D",
    );

    expect(() => buildAmoEndpointUrls("../evil")).toThrow(/Invalid/);
    expect(() => buildAmoEndpointUrls("a/b")).toThrow(/Invalid/);
    expect(() => urls.uploadDetailUrl("../bad")).toThrow(/Invalid/);
  });

  test("createAmoJwtToken emits a valid HS256 JWT within AMO's 300s lifetime limit", () => {
    const token = createAmoJwtToken({
      issuer: "user:12345:67",
      secret: "amo-test-secret",
      nowSeconds: 1_700_000_000,
      jti: "nonce-123",
    });
    const parts = token.split(".");
    expect(parts.length).toBe(3);

    const header = JSON.parse(
      Buffer.from(parts[0], "base64url").toString("utf8"),
    );
    const payload = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8"),
    );
    expect(header).toEqual({ alg: "HS256", typ: "JWT" });
    expect(payload).toEqual({
      iss: "user:12345:67",
      jti: "nonce-123",
      iat: 1_699_999_970,
      exp: 1_700_000_180,
    });
    expect(payload.exp - payload.iat).toBeLessThanOrEqual(300);

    const expectedSig = createHmac("sha256", "amo-test-secret")
      .update(`${parts[0]}.${parts[1]}`)
      .digest("base64url");
    expect(parts[2]).toBe(expectedSig);

    expect(() =>
      createAmoJwtToken({
        issuer: "user:1:2",
        secret: "sec",
        lifetimeSeconds: 300,
        clockSkewSeconds: 30,
      }),
    ).toThrow(/300s/);
  });

  test("parsePublishAmoArgs validates CLI flags, source archive extensions, and env defaults", () => {
    const env = {
      AMO_ADDON_ID: "pi-browser-translation@limin411.github.io",
      AMO_JWT_ISSUER: "user:123:45",
      AMO_JWT_SECRET: "amo-secret",
    };

    expect(parsePublishAmoArgs(["--status"], env)).toEqual({
      addonId: "pi-browser-translation@limin411.github.io",
      jwtIssuer: "user:123:45",
      jwtSecret: "amo-secret",
      channel: "listed",
      releaseNotesLocale: "en-US",
      uploadOnly: false,
      statusOnly: true,
      pollIntervalMs: 5_000,
      pollTimeoutMs: 300_000,
    });

    expect(
      parsePublishAmoArgs(
        [
          "--zip=dist/firefox.zip",
          "--source=dist/source.tar.gz",
          "--channel",
          "unlisted",
          "--license",
          "MIT",
          "--approval-notes-file",
          "notes.txt",
          "--release-notes-file",
          "RELEASE_NOTES.md",
        ],
        env,
      ),
    ).toEqual({
      zipPath: "dist/firefox.zip",
      sourcePath: "dist/source.tar.gz",
      addonId: "pi-browser-translation@limin411.github.io",
      jwtIssuer: "user:123:45",
      jwtSecret: "amo-secret",
      channel: "unlisted",
      license: "MIT",
      approvalNotesFile: "notes.txt",
      releaseNotesFile: "RELEASE_NOTES.md",
      releaseNotesLocale: "en-US",
      uploadOnly: false,
      statusOnly: false,
      pollIntervalMs: 5_000,
      pollTimeoutMs: 300_000,
    });

    expect(() => parsePublishAmoArgs([], env)).toThrow(/--zip/);
    expect(() =>
      parsePublishAmoArgs(["--zip", "a.zip", "--source", "src.rar"], env),
    ).toThrow(/Unsupported --source/);
    expect(() =>
      parsePublishAmoArgs(["--zip", "a.zip", "--channel", "beta"], env),
    ).toThrow(/Unsupported --channel/);
    expect(() =>
      parsePublishAmoArgs(["--status", "--upload-only"], env),
    ).toThrow(/cannot be combined/);
  });

  test("publishAmoAddon handles status, upload polling, source multipart submission, release_notes patch, validation abort, and secret redaction", async () => {
    const baseEnv = {
      AMO_ADDON_ID: "pi-browser-translation@limin411.github.io",
      AMO_JWT_ISSUER: "user:123:45",
      AMO_JWT_SECRET: "super-secret-amo-jwt",
    };

    // 1. --status uses JWT auth header
    const statusFetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      expect(String(input)).toBe(
        "https://addons.mozilla.org/api/v5/addons/addon/pi-browser-translation%40limin411.github.io/",
      );
      const auth = (init?.headers as Record<string, string> | undefined)
        ?.Authorization;
      expect(auth?.startsWith("JWT ")).toBe(true);
      return new Response(
        JSON.stringify({
          id: 99,
          status: "public",
          current_version: { id: 10, version: "0.7.1", channel: "listed" },
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    const statusResult = await publishAmoAddon(
      parsePublishAmoArgs(["--status"], baseEnv),
      { fetchImpl: statusFetch, nowSeconds: () => 1_700_000_000 },
    );
    expect(statusResult.mode).toBe("status");
    expect(statusResult.status?.current_version?.version).toBe("0.7.1");

    // 2. Full upload -> poll -> POST version (with source + approval_notes) -> PATCH release_notes
    const calls: string[] = [];
    const sleeps: number[] = [];
    let pollCount = 0;
    const publishFetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      calls.push(`${method} ${url}`);
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization.startsWith("JWT ")).toBe(true);

      if (url.endsWith("/api/v5/addons/upload/") && method === "POST") {
        expect(init?.body).toBeInstanceOf(FormData);
        const form = init?.body as FormData;
        expect(form.get("channel")).toBe("listed");
        const file = form.get("upload") as File;
        expect(file.name).toBe("firefox.zip");
        return new Response(
          JSON.stringify({
            uuid: "upload-uuid-01",
            channel: "listed",
            processed: false,
            valid: false,
          }),
          { status: 201 },
        );
      }

      if (url.includes("/api/v5/addons/upload/upload-uuid-01/")) {
        pollCount += 1;
        return new Response(
          JSON.stringify({
            uuid: "upload-uuid-01",
            channel: "listed",
            processed: pollCount >= 2,
            valid: pollCount >= 2,
            version: "0.7.1",
            validation: { errors: 0, warnings: 0, messages: [] },
          }),
          { status: 200 },
        );
      }

      if (url.endsWith("/versions/") && method === "POST") {
        expect(init?.body).toBeInstanceOf(FormData);
        const form = init?.body as FormData;
        expect(form.get("upload")).toBe("upload-uuid-01");
        expect(form.get("approval_notes")).toBe(
          "Build via bun run build:firefox",
        );
        const src = form.get("source") as File;
        expect(src.name).toBe("source.zip");
        return new Response(
          JSON.stringify({ id: 555, version: "0.7.1", channel: "listed" }),
          { status: 201 },
        );
      }

      if (url.endsWith("/versions/555/") && method === "PATCH") {
        expect(headers["Content-Type"]).toBe("application/json");
        expect(JSON.parse(String(init?.body))).toEqual({
          release_notes: { "en-US": "Bug fixes and improvements." },
        });
        return new Response(
          JSON.stringify({
            id: 555,
            version: "0.7.1",
            channel: "listed",
            release_notes: { "en-US": "Bug fixes and improvements." },
          }),
          { status: 200 },
        );
      }

      throw new Error(`Unexpected call: ${method} ${url}`);
    }) as typeof fetch;

    const publishResult = await publishAmoAddon(
      parsePublishAmoArgs(
        [
          "--zip",
          "dist/firefox.zip",
          "--source",
          "dist/source.zip",
          "--approval-notes-file",
          "approval.txt",
          "--release-notes-file",
          "notes.md",
          "--poll-interval-ms",
          "10",
          "--poll-timeout-ms",
          "200",
        ],
        baseEnv,
      ),
      {
        fetchImpl: publishFetch,
        sleepImpl: async (ms) => {
          sleeps.push(ms);
        },
        nowSeconds: () => 1_700_000_000,
        readFileBytes: () => new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
        readTextFile: (filePath) =>
          filePath.includes("approval")
            ? "Build via bun run build:firefox"
            : "Bug fixes and improvements.",
      },
    );

    expect(publishResult.mode).toBe("publish");
    expect(publishResult.version?.id).toBe(555);
    expect(publishResult.releaseNotesUpdated).toBe(true);
    expect(sleeps).toEqual([10, 10]);
    expect(calls).toEqual([
      "POST https://addons.mozilla.org/api/v5/addons/upload/",
      "GET https://addons.mozilla.org/api/v5/addons/upload/upload-uuid-01/?full_check=true&addon=pi-browser-translation%40limin411.github.io",
      "GET https://addons.mozilla.org/api/v5/addons/upload/upload-uuid-01/?full_check=true&addon=pi-browser-translation%40limin411.github.io",
      "POST https://addons.mozilla.org/api/v5/addons/addon/pi-browser-translation%40limin411.github.io/versions/",
      "PATCH https://addons.mozilla.org/api/v5/addons/addon/pi-browser-translation%40limin411.github.io/versions/555/",
    ]);

    // 3. Invalid validation aborts before POST /versions/
    const invalidFetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input);
      if (url.endsWith("/api/v5/addons/upload/") && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            uuid: "bad-upload",
            processed: true,
            valid: false,
            validation: {
              errors: 1,
              warnings: 0,
              messages: [
                {
                  type: "error",
                  id: ["MANIFEST", "MISSING"],
                  message: "Missing manifest.json",
                },
              ],
            },
          }),
          { status: 201 },
        );
      }
      throw new Error(`Should not call ${url} after invalid upload`);
    }) as typeof fetch;

    await expect(
      publishAmoAddon(
        parsePublishAmoArgs(["--zip", "dist/firefox.zip"], baseEnv),
        {
          fetchImpl: invalidFetch,
          readFileBytes: () => new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
        },
      ),
    ).rejects.toThrow(/Missing manifest\.json/);

    // 4. Error responses redact JWT secrets
    const errorFetch = (async () =>
      new Response("Invalid secret super-secret-amo-jwt", {
        status: 401,
      })) as typeof fetch;

    await expect(
      publishAmoAddon(parsePublishAmoArgs(["--status"], baseEnv), {
        fetchImpl: errorFetch,
      }),
    ).rejects.toThrow(/\[REDACTED\]/);
  });

  test("publish-amo.ts compiles cleanly with Bun.build", async () => {
    const dryRun = await Bun.build({
      entrypoints: [
        path.resolve(import.meta.dir, "..", "scripts", "publish-amo.ts"),
      ],
      target: "bun",
    });
    expect(dryRun.success).toBe(true);
  });
});
