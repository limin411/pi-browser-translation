import { describe, expect, test } from "bun:test";
import { createVerify, generateKeyPairSync } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  buildCwsEndpointUrls,
  CWS_READONLY_SCOPE,
  CWS_WRITE_SCOPE,
  createServiceAccountJwtAssertion,
  parsePublishCwsArgs,
  parseServiceAccountKey,
  publishChromeWebStore,
} from "../scripts/publish-cws.ts";

const TEST_RSA = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

const SAMPLE_SA_KEY = {
  type: "service_account",
  project_id: "example-project",
  private_key_id: "test-key-id-01",
  private_key: TEST_RSA.privateKey,
  client_email: "cws-bot@example-project.iam.gserviceaccount.com",
  token_uri: "https://oauth2.googleapis.com/token",
};

describe("Chrome Web Store API v2 publisher script", () => {
  test("buildCwsEndpointUrls builds API v2 upload, publish, and fetchStatus URLs", () => {
    const urls = buildCwsEndpointUrls(
      "00000000-0000-0000-0000-000000000000",
      "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    );
    expect(urls).toEqual({
      uploadUrl:
        "https://chromewebstore.googleapis.com/upload/v2/publishers/00000000-0000-0000-0000-000000000000/items/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa:upload",
      publishUrl:
        "https://chromewebstore.googleapis.com/v2/publishers/00000000-0000-0000-0000-000000000000/items/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa:publish",
      fetchStatusUrl:
        "https://chromewebstore.googleapis.com/v2/publishers/00000000-0000-0000-0000-000000000000/items/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa:fetchStatus",
    });

    expect(() => buildCwsEndpointUrls("../bad", "abc")).toThrow(/Invalid/);
    expect(() => buildCwsEndpointUrls("pub-1", "bad/id")).toThrow(/Invalid/);
  });

  test("parseServiceAccountKey supports raw JSON, base64 JSON, and file paths", () => {
    const rawJson = JSON.stringify(SAMPLE_SA_KEY);
    const fromJson = parseServiceAccountKey(rawJson);
    expect(fromJson.client_email).toBe(SAMPLE_SA_KEY.client_email);
    expect(fromJson.private_key_id).toBe("test-key-id-01");
    expect(fromJson.token_uri).toBe("https://oauth2.googleapis.com/token");

    const fromBase64 = parseServiceAccountKey(
      Buffer.from(rawJson, "utf8").toString("base64"),
    );
    expect(fromBase64.client_email).toBe(SAMPLE_SA_KEY.client_email);

    const tempDir = mkdtempSync(path.join(tmpdir(), "pi-cws-key-"));
    try {
      const keyFile = path.join(tempDir, "sa.json");
      writeFileSync(keyFile, rawJson, "utf8");
      const fromFile = parseServiceAccountKey(keyFile);
      expect(fromFile.client_email).toBe(SAMPLE_SA_KEY.client_email);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }

    expect(() => parseServiceAccountKey("")).toThrow(/Missing/);
    expect(() => parseServiceAccountKey('{"client_email":"a@b"}')).toThrow(
      /private_key/,
    );
    expect(() => parseServiceAccountKey("not-json-or-file")).toThrow();
  });

  test("createServiceAccountJwtAssertion emits a valid RS256 signed JWT", () => {
    const parsedKey = parseServiceAccountKey(JSON.stringify(SAMPLE_SA_KEY));
    const jwt = createServiceAccountJwtAssertion(parsedKey, {
      scope: CWS_WRITE_SCOPE,
      nowSeconds: 1_700_000_000,
    });
    const parts = jwt.split(".");
    expect(parts.length).toBe(3);

    const header = JSON.parse(
      Buffer.from(parts[0], "base64url").toString("utf8"),
    );
    const payload = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8"),
    );
    expect(header).toEqual({
      alg: "RS256",
      typ: "JWT",
      kid: "test-key-id-01",
    });
    expect(payload).toEqual({
      iss: SAMPLE_SA_KEY.client_email,
      scope: CWS_WRITE_SCOPE,
      aud: "https://oauth2.googleapis.com/token",
      iat: 1_700_000_000,
      exp: 1_700_003_600,
    });

    const verifier = createVerify("RSA-SHA256");
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    expect(
      verifier.verify(TEST_RSA.publicKey, Buffer.from(parts[2], "base64url")),
    ).toBe(true);
  });

  test("parsePublishCwsArgs validates CLI flags and environment defaults", () => {
    const env = {
      CWS_PUBLISHER_ID: "pub-123",
      CWS_EXTENSION_ID: "ext-456",
      CWS_SERVICE_ACCOUNT_KEY: JSON.stringify(SAMPLE_SA_KEY),
    };

    expect(parsePublishCwsArgs(["--status"], env)).toEqual({
      publisherId: "pub-123",
      extensionId: "ext-456",
      serviceAccountKeyInput: env.CWS_SERVICE_ACCOUNT_KEY,
      publishType: "DEFAULT_PUBLISH",
      uploadOnly: false,
      statusOnly: true,
      pollIntervalMs: 5_000,
      pollTimeoutMs: 300_000,
    });

    expect(
      parsePublishCwsArgs(
        [
          "--zip=dist/chrome.zip",
          "--publish-type",
          "STAGED_PUBLISH",
          "--poll-interval-ms",
          "1000",
          "--poll-timeout-ms=10000",
        ],
        env,
      ),
    ).toEqual({
      zipPath: "dist/chrome.zip",
      publisherId: "pub-123",
      extensionId: "ext-456",
      serviceAccountKeyInput: env.CWS_SERVICE_ACCOUNT_KEY,
      publishType: "STAGED_PUBLISH",
      uploadOnly: false,
      statusOnly: false,
      pollIntervalMs: 1_000,
      pollTimeoutMs: 10_000,
    });

    expect(() => parsePublishCwsArgs([], env)).toThrow(/--zip/);
    expect(() =>
      parsePublishCwsArgs(["--status", "--upload-only"], env),
    ).toThrow(/cannot be combined/);
    expect(() =>
      parsePublishCwsArgs(["--zip", "a.zip", "--publish-type", "INVALID"], env),
    ).toThrow(/Unsupported --publish-type/);
    expect(() => parsePublishCwsArgs(["--status=true"], env)).toThrow(
      /does not accept a value/,
    );
    expect(() => parsePublishCwsArgs(["--unknown"], env)).toThrow(
      /Unknown argument/,
    );
  });

  test("publishChromeWebStore handles status, async upload polling, upload-only, and publish", async () => {
    const baseEnv = {
      CWS_PUBLISHER_ID: "pub-01",
      CWS_EXTENSION_ID: "ext-01",
      CWS_SERVICE_ACCOUNT_KEY: JSON.stringify(SAMPLE_SA_KEY),
    };

    // 1. Read-only --status uses readonly scope and calls :fetchStatus
    const statusCalls: Array<{ url: string; method: string; body?: string }> =
      [];
    const statusFetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      statusCalls.push({
        url,
        method,
        ...(typeof init?.body === "string" ? { body: init.body } : {}),
      });
      if (url === "https://oauth2.googleapis.com/token") {
        const params = new URLSearchParams(String(init?.body ?? ""));
        const assertion = params.get("assertion") ?? "";
        const payload = JSON.parse(
          Buffer.from(assertion.split(".")[1], "base64url").toString("utf8"),
        );
        expect(payload.scope).toBe(CWS_READONLY_SCOPE);
        return new Response(JSON.stringify({ access_token: "tok-readonly" }), {
          status: 200,
        });
      }
      expect(init?.headers).toEqual({ Authorization: "Bearer tok-readonly" });
      return new Response(
        JSON.stringify({
          itemId: "ext-01",
          publishedItemRevisionStatus: {
            state: "PUBLISHED",
            distributionChannels: [{ crxVersion: "0.3.0" }],
          },
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    const statusResult = await publishChromeWebStore(
      parsePublishCwsArgs(["--status"], baseEnv),
      { fetchImpl: statusFetch },
    );
    expect(statusResult.mode).toBe("status");
    expect(
      statusResult.status?.publishedItemRevisionStatus
        ?.distributionChannels?.[0]?.crxVersion,
    ).toBe("0.3.0");
    expect(statusCalls.map((c) => c.url)).toEqual([
      "https://oauth2.googleapis.com/token",
      "https://chromewebstore.googleapis.com/v2/publishers/pub-01/items/ext-01:fetchStatus",
    ]);

    // 2. Full publish with IN_PROGRESS polling -> SUCCEEDED -> :publish
    let pollCount = 0;
    const sleeps: number[] = [];
    const publishCalls: Array<{ url: string; method: string }> = [];
    const publishFetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input);
      publishCalls.push({ url, method: init?.method ?? "GET" });
      if (url === "https://oauth2.googleapis.com/token") {
        return new Response(JSON.stringify({ access_token: "tok-write" }), {
          status: 200,
        });
      }
      if (url.endsWith(":upload")) {
        expect(init?.body).toBeInstanceOf(Uint8Array);
        return new Response(
          JSON.stringify({
            itemId: "ext-01",
            crxVersion: "0.5.2",
            uploadState: "IN_PROGRESS",
          }),
          { status: 200 },
        );
      }
      if (url.endsWith(":fetchStatus")) {
        pollCount += 1;
        return new Response(
          JSON.stringify({
            itemId: "ext-01",
            lastAsyncUploadState: pollCount >= 2 ? "SUCCEEDED" : "IN_PROGRESS",
          }),
          { status: 200 },
        );
      }
      if (url.endsWith(":publish")) {
        expect(JSON.parse(String(init?.body))).toEqual({
          publishType: "STAGED_PUBLISH",
        });
        return new Response(
          JSON.stringify({ itemId: "ext-01", state: "PENDING_REVIEW" }),
          { status: 200 },
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    }) as typeof fetch;

    const publishResult = await publishChromeWebStore(
      parsePublishCwsArgs(
        [
          "--zip",
          "fake.zip",
          "--publish-type",
          "STAGED_PUBLISH",
          "--poll-interval-ms",
          "50",
          "--poll-timeout-ms",
          "500",
        ],
        baseEnv,
      ),
      {
        fetchImpl: publishFetch,
        sleepImpl: async (ms) => {
          sleeps.push(ms);
        },
        readFileBytes: () => new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
      },
    );

    expect(publishResult.mode).toBe("publish");
    expect(publishResult.upload?.uploadState).toBe("SUCCEEDED");
    expect(publishResult.upload?.crxVersion).toBe("0.5.2");
    expect(publishResult.publish?.state).toBe("PENDING_REVIEW");
    expect(sleeps).toEqual([50, 50]);
    expect(publishCalls.map((c) => `${c.method} ${c.url}`)).toEqual([
      "POST https://oauth2.googleapis.com/token",
      "POST https://chromewebstore.googleapis.com/upload/v2/publishers/pub-01/items/ext-01:upload",
      "GET https://chromewebstore.googleapis.com/v2/publishers/pub-01/items/ext-01:fetchStatus",
      "GET https://chromewebstore.googleapis.com/v2/publishers/pub-01/items/ext-01:fetchStatus",
      "POST https://chromewebstore.googleapis.com/v2/publishers/pub-01/items/ext-01:publish",
    ]);

    // 3. Failed upload surfaces explicit error and never calls :publish
    const failedFetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "https://oauth2.googleapis.com/token") {
        return new Response(JSON.stringify({ access_token: "tok-write" }), {
          status: 200,
        });
      }
      if (url.endsWith(":upload")) {
        return new Response(
          JSON.stringify({ itemId: "ext-01", uploadState: "FAILED" }),
          { status: 200 },
        );
      }
      throw new Error(`Should not call ${url} after failed upload`);
    }) as typeof fetch;

    await expect(
      publishChromeWebStore(
        parsePublishCwsArgs(["--zip", "fake.zip"], baseEnv),
        {
          fetchImpl: failedFetch,
          readFileBytes: () => new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
        },
      ),
    ).rejects.toThrow(/uploadState=FAILED/);
  });

  test("publish-cws.ts compiles cleanly with Bun.build", async () => {
    const dryRun = await Bun.build({
      entrypoints: [
        path.resolve(import.meta.dir, "..", "scripts", "publish-cws.ts"),
      ],
      target: "bun",
    });
    expect(dryRun.success).toBe(true);
  });
});
