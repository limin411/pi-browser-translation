import { describe, expect, test } from "bun:test";
import path from "node:path";
import {
  buildEdgeEndpointUrls,
  extractEdgeOperationId,
  parsePublishEdgeArgs,
  publishEdgeAddons,
} from "../scripts/publish-edge.ts";

describe("Microsoft Edge Add-ons API v1.1 publisher script", () => {
  test("buildEdgeEndpointUrls builds upload, publish, and operation status URLs", () => {
    const urls = buildEdgeEndpointUrls("00000000-0000-0000-0000-000000000001");
    expect(urls.uploadUrl).toBe(
      "https://api.addons.microsoftedge.microsoft.com/v1/products/00000000-0000-0000-0000-000000000001/submissions/draft/package",
    );
    expect(urls.publishUrl).toBe(
      "https://api.addons.microsoftedge.microsoft.com/v1/products/00000000-0000-0000-0000-000000000001/submissions",
    );
    expect(urls.uploadOperationUrl("op-up-123")).toBe(
      "https://api.addons.microsoftedge.microsoft.com/v1/products/00000000-0000-0000-0000-000000000001/submissions/draft/package/operations/op-up-123",
    );
    expect(urls.publishOperationUrl("op-pub-456")).toBe(
      "https://api.addons.microsoftedge.microsoft.com/v1/products/00000000-0000-0000-0000-000000000001/submissions/operations/op-pub-456",
    );

    expect(() => buildEdgeEndpointUrls("../bad")).toThrow(/Invalid/);
    expect(() => urls.uploadOperationUrl("bad/id")).toThrow(/Invalid/);
    expect(() => urls.publishOperationUrl("")).toThrow(/Missing/);
  });

  test("extractEdgeOperationId parses raw IDs and full Location URLs", () => {
    expect(extractEdgeOperationId("op-12345")).toBe("op-12345");
    expect(
      extractEdgeOperationId(
        "https://api.addons.microsoftedge.microsoft.com/v1/products/p1/submissions/draft/package/operations/op-999?api-version=1.1",
      ),
    ).toBe("op-999");
    expect(extractEdgeOperationId("/operations/op-777/")).toBe("op-777");
    expect(() => extractEdgeOperationId(null)).toThrow(/Location header/);
    expect(() => extractEdgeOperationId("   ")).toThrow(/Location header/);
  });

  test("parsePublishEdgeArgs validates CLI flags and environment defaults", () => {
    const env = {
      EDGE_PRODUCT_ID: "prod-123",
      EDGE_CLIENT_ID: "client-456",
      EDGE_API_KEY: "secret-key-789",
    };

    expect(
      parsePublishEdgeArgs(
        ["--status", "--operation-id", "op-1", "--operation-kind", "upload"],
        env,
      ),
    ).toEqual({
      productId: "prod-123",
      clientId: "client-456",
      apiKey: "secret-key-789",
      uploadOnly: false,
      statusOnly: true,
      operationId: "op-1",
      operationKind: "upload",
      pollIntervalMs: 5_000,
      pollTimeoutMs: 300_000,
    });

    expect(
      parsePublishEdgeArgs(
        [
          "--zip=dist/edge.zip",
          "--notes=Automated release",
          "--poll-interval-ms",
          "500",
          "--poll-timeout-ms=5000",
        ],
        env,
      ),
    ).toEqual({
      zipPath: "dist/edge.zip",
      productId: "prod-123",
      clientId: "client-456",
      apiKey: "secret-key-789",
      notes: "Automated release",
      uploadOnly: false,
      statusOnly: false,
      operationKind: "publish",
      pollIntervalMs: 500,
      pollTimeoutMs: 5_000,
    });

    expect(() => parsePublishEdgeArgs(["--status"], env)).toThrow(
      /--operation-id/,
    );
    expect(() => parsePublishEdgeArgs([], env)).toThrow(/--zip/);
    expect(() =>
      parsePublishEdgeArgs(["--status", "--upload-only"], env),
    ).toThrow(/cannot be combined/);
    expect(() =>
      parsePublishEdgeArgs(
        ["--status", "--operation-id", "op-1", "--operation-kind", "bad"],
        env,
      ),
    ).toThrow(/Unsupported --operation-kind/);
    expect(() =>
      parsePublishEdgeArgs(["--zip", "a.zip"], {
        EDGE_PRODUCT_ID: "prod-123",
        EDGE_CLIENT_ID: "client-456",
      }),
    ).toThrow(/EDGE_API_KEY/);
  });

  test("publishEdgeAddons handles status, async upload/publish polling, upload-only, failure redaction, and InProgressSubmission", async () => {
    const baseEnv = {
      EDGE_PRODUCT_ID: "prod-01",
      EDGE_CLIENT_ID: "client-01",
      EDGE_API_KEY: "super-secret-edge-key",
    };

    // 1. --status queries the requested operation endpoint with v1.1 headers
    const statusFetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      expect(String(input)).toBe(
        "https://api.addons.microsoftedge.microsoft.com/v1/products/prod-01/submissions/operations/op-pub-1",
      );
      expect(init?.method).toBe("GET");
      expect(init?.headers).toEqual({
        Authorization: "ApiKey super-secret-edge-key",
        "X-ClientID": "client-01",
      });
      return new Response(
        JSON.stringify({ id: "op-pub-1", status: "Succeeded" }),
        { status: 200 },
      );
    }) as typeof fetch;

    const statusResult = await publishEdgeAddons(
      parsePublishEdgeArgs(["--status", "--operation-id", "op-pub-1"], baseEnv),
      { fetchImpl: statusFetch },
    );
    expect(statusResult.mode).toBe("status");
    expect(statusResult.status?.status).toBe("Succeeded");

    // 2. Full upload -> poll -> publish -> poll flow
    const calls: string[] = [];
    const sleeps: number[] = [];
    let uploadPolls = 0;
    let publishPolls = 0;
    const publishFetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      calls.push(`${method} ${url}`);
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe("ApiKey super-secret-edge-key");
      expect(headers["X-ClientID"]).toBe("client-01");

      if (url.endsWith("/submissions/draft/package") && method === "POST") {
        expect(headers["Content-Type"]).toBe("application/zip");
        expect(init?.body).toBeInstanceOf(Uint8Array);
        return new Response("", {
          status: 202,
          headers: {
            Location:
              "https://api.addons.microsoftedge.microsoft.com/v1/products/prod-01/submissions/draft/package/operations/up-1",
          },
        });
      }
      if (url.endsWith("/draft/package/operations/up-1")) {
        uploadPolls += 1;
        return new Response(
          JSON.stringify({
            id: "up-1",
            status: uploadPolls >= 2 ? "Succeeded" : "InProgress",
          }),
          { status: 200 },
        );
      }
      if (url.endsWith("/submissions") && method === "POST") {
        expect(headers["Content-Type"]).toBe("application/json");
        expect(JSON.parse(String(init?.body))).toEqual({
          notes: "Notes from file",
        });
        return new Response("", {
          status: 202,
          headers: { Location: "pub-1" },
        });
      }
      if (url.endsWith("/submissions/operations/pub-1")) {
        publishPolls += 1;
        return new Response(
          JSON.stringify({ id: "pub-1", status: "Succeeded" }),
          { status: 200 },
        );
      }
      throw new Error(`Unexpected request: ${method} ${url}`);
    }) as typeof fetch;

    const publishResult = await publishEdgeAddons(
      parsePublishEdgeArgs(
        [
          "--zip",
          "edge.zip",
          "--notes-file",
          "notes.txt",
          "--poll-interval-ms",
          "25",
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
        readFileBytes: () => new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
        readTextFile: () => "  Notes from file  \n",
      },
    );

    expect(publishResult.mode).toBe("publish");
    expect(publishResult.uploadOperation?.status).toBe("Succeeded");
    expect(publishResult.publishOperation?.status).toBe("Succeeded");
    expect(publishPolls).toBe(1);
    expect(sleeps).toEqual([25]);
    expect(calls).toEqual([
      "POST https://api.addons.microsoftedge.microsoft.com/v1/products/prod-01/submissions/draft/package",
      "GET https://api.addons.microsoftedge.microsoft.com/v1/products/prod-01/submissions/draft/package/operations/up-1",
      "GET https://api.addons.microsoftedge.microsoft.com/v1/products/prod-01/submissions/draft/package/operations/up-1",
      "POST https://api.addons.microsoftedge.microsoft.com/v1/products/prod-01/submissions",
      "GET https://api.addons.microsoftedge.microsoft.com/v1/products/prod-01/submissions/operations/pub-1",
    ]);

    // 3. --upload-only never calls POST /submissions
    const uploadOnlyFetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input);
      if (url.endsWith("/draft/package") && init?.method === "POST") {
        return new Response("", {
          status: 202,
          headers: { Location: "up-only" },
        });
      }
      if (url.endsWith("/operations/up-only")) {
        return new Response(
          JSON.stringify({ id: "up-only", status: "Succeeded" }),
          { status: 200 },
        );
      }
      throw new Error(`Unexpected call in upload-only mode: ${url}`);
    }) as typeof fetch;

    const uploadOnlyResult = await publishEdgeAddons(
      parsePublishEdgeArgs(["--zip", "edge.zip", "--upload-only"], baseEnv),
      {
        fetchImpl: uploadOnlyFetch,
        readFileBytes: () => new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
      },
    );
    expect(uploadOnlyResult.mode).toBe("upload");

    // 4. Failed upload aborts without calling publish and redacts API key
    const failedUploadFetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input);
      if (url.endsWith("/draft/package") && init?.method === "POST") {
        return new Response("Bad key super-secret-edge-key", { status: 401 });
      }
      throw new Error(`Should not call ${url}`);
    }) as typeof fetch;

    await expect(
      publishEdgeAddons(parsePublishEdgeArgs(["--zip", "edge.zip"], baseEnv), {
        fetchImpl: failedUploadFetch,
        readFileBytes: () => new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
      }),
    ).rejects.toThrow(/\[REDACTED\]/);

    // 5. InProgressSubmission surfaces an actionable error message
    const overlapFetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input);
      if (url.endsWith("/draft/package") && init?.method === "POST") {
        return new Response("", {
          status: 202,
          headers: { Location: "up-ok" },
        });
      }
      if (url.endsWith("/operations/up-ok")) {
        return new Response(
          JSON.stringify({ id: "up-ok", status: "Succeeded" }),
          { status: 200 },
        );
      }
      if (url.endsWith("/submissions") && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            errorCode: "InProgressSubmission",
            message: "Submission already in review",
          }),
          { status: 400 },
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    }) as typeof fetch;

    await expect(
      publishEdgeAddons(parsePublishEdgeArgs(["--zip", "edge.zip"], baseEnv), {
        fetchImpl: overlapFetch,
        readFileBytes: () => new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
      }),
    ).rejects.toThrow(/already in review/);
  });

  test("publish-edge.ts compiles cleanly with Bun.build", async () => {
    const dryRun = await Bun.build({
      entrypoints: [
        path.resolve(import.meta.dir, "..", "scripts", "publish-edge.ts"),
      ],
      target: "bun",
    });
    expect(dryRun.success).toBe(true);
  });
});
