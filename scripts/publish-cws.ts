import { createSign } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

export const CWS_API_ORIGIN = "https://chromewebstore.googleapis.com";
export const DEFAULT_GOOGLE_TOKEN_URI = "https://oauth2.googleapis.com/token";
export const CWS_WRITE_SCOPE = "https://www.googleapis.com/auth/chromewebstore";
export const CWS_READONLY_SCOPE =
  "https://www.googleapis.com/auth/chromewebstore.readonly";
export const SUPPORTED_PUBLISH_TYPES = [
  "DEFAULT_PUBLISH",
  "STAGED_PUBLISH",
] as const;
export type CwsPublishType = (typeof SUPPORTED_PUBLISH_TYPES)[number];

export const DEFAULT_POLL_INTERVAL_MS = 5_000;
export const DEFAULT_POLL_TIMEOUT_MS = 300_000;

export interface ServiceAccountKey {
  readonly type?: string;
  readonly client_email: string;
  readonly private_key: string;
  readonly private_key_id?: string;
  readonly token_uri: string;
}

export interface ParsedPublishCwsArgs {
  readonly zipPath?: string;
  readonly publisherId: string;
  readonly extensionId: string;
  readonly serviceAccountKeyInput: string;
  readonly publishType: CwsPublishType;
  readonly uploadOnly: boolean;
  readonly statusOnly: boolean;
  readonly pollIntervalMs: number;
  readonly pollTimeoutMs: number;
}

export interface CwsEndpointUrls {
  readonly uploadUrl: string;
  readonly publishUrl: string;
  readonly fetchStatusUrl: string;
}

export interface CwsUploadResponse {
  readonly name?: string;
  readonly itemId?: string;
  readonly crxVersion?: string;
  readonly uploadState?: string;
}

export interface CwsPublishResponse {
  readonly name?: string;
  readonly itemId?: string;
  readonly state?: string;
}

export interface CwsDistributionChannel {
  readonly crxVersion?: string;
  readonly deployPercentage?: number;
}

export interface CwsRevisionStatus {
  readonly state?: string;
  readonly distributionChannels?: ReadonlyArray<CwsDistributionChannel>;
}

export interface CwsFetchStatusResponse {
  readonly name?: string;
  readonly itemId?: string;
  readonly publishedItemRevisionStatus?: CwsRevisionStatus;
  readonly submittedItemRevisionStatus?: CwsRevisionStatus;
  readonly lastAsyncUploadState?: string;
  readonly takenDown?: boolean;
  readonly warned?: boolean;
}

export interface PublishCwsResult {
  readonly mode: "status" | "upload" | "publish";
  readonly publisherId: string;
  readonly extensionId: string;
  readonly status?: CwsFetchStatusResponse;
  readonly upload?: CwsUploadResponse;
  readonly publish?: CwsPublishResponse;
}

export interface PublishCwsDeps {
  readonly fetchImpl?: typeof fetch;
  readonly sleepImpl?: (ms: number) => Promise<void>;
  readonly nowSeconds?: () => number;
  readonly readFileBytes?: (filePath: string) => Uint8Array;
}

function base64UrlEncode(input: string | Buffer): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function isSupportedPublishType(value: string): value is CwsPublishType {
  return (SUPPORTED_PUBLISH_TYPES as readonly string[]).includes(value);
}

function assertValidResourceId(label: string, value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error(`Missing required ${label}`);
  }
  if (!/^[A-Za-z0-9._-]+$/.test(trimmed)) {
    throw new Error(
      `Invalid ${label} "${trimmed}": expected alphanumeric, dot, underscore, or hyphen characters only`,
    );
  }
  return trimmed;
}

function parsePositiveIntegerFlag(flag: string, raw: string): number {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(
      `Invalid ${flag} value "${raw}": expected positive integer`,
    );
  }
  const num = Number(trimmed);
  if (!Number.isSafeInteger(num) || num <= 0) {
    throw new Error(
      `Invalid ${flag} value "${raw}": expected positive integer`,
    );
  }
  return num;
}

export function buildCwsEndpointUrls(
  publisherId: string,
  extensionId: string,
): CwsEndpointUrls {
  const pub = assertValidResourceId("publisher ID", publisherId);
  const ext = assertValidResourceId("extension ID", extensionId);
  const resource = `publishers/${encodeURIComponent(pub)}/items/${encodeURIComponent(ext)}`;
  return {
    uploadUrl: `${CWS_API_ORIGIN}/upload/v2/${resource}:upload`,
    publishUrl: `${CWS_API_ORIGIN}/v2/${resource}:publish`,
    fetchStatusUrl: `${CWS_API_ORIGIN}/v2/${resource}:fetchStatus`,
  };
}

export function parseServiceAccountKey(rawOrPath: string): ServiceAccountKey {
  const trimmed = rawOrPath.trim();
  if (!trimmed) {
    throw new Error("Missing service account key");
  }

  let jsonText = trimmed;
  if (!trimmed.startsWith("{")) {
    const resolvedPath = path.resolve(trimmed);
    if (existsSync(resolvedPath) && statSync(resolvedPath).isFile()) {
      jsonText = readFileSync(resolvedPath, "utf8").trim();
    } else {
      const decoded = Buffer.from(trimmed, "base64").toString("utf8").trim();
      if (decoded.startsWith("{")) {
        jsonText = decoded;
      } else {
        throw new Error(
          `Service account key is neither valid JSON, base64 JSON, nor an existing file: ${trimmed}`,
        );
      }
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    throw new Error(
      `Failed to parse service account key JSON: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Service account key JSON must be an object");
  }

  const record = parsed as Record<string, unknown>;
  const clientEmail =
    typeof record.client_email === "string" ? record.client_email.trim() : "";
  const privateKey =
    typeof record.private_key === "string" ? record.private_key.trim() : "";
  const tokenUri =
    typeof record.token_uri === "string" && record.token_uri.trim()
      ? record.token_uri.trim()
      : DEFAULT_GOOGLE_TOKEN_URI;
  const privateKeyId =
    typeof record.private_key_id === "string" && record.private_key_id.trim()
      ? record.private_key_id.trim()
      : undefined;
  const keyType =
    typeof record.type === "string" && record.type.trim()
      ? record.type.trim()
      : undefined;

  if (!clientEmail) {
    throw new Error('Service account key JSON is missing "client_email"');
  }
  if (!privateKey.includes("PRIVATE KEY")) {
    throw new Error('Service account key JSON is missing a PEM "private_key"');
  }

  return {
    ...(keyType ? { type: keyType } : {}),
    client_email: clientEmail,
    private_key: privateKey,
    ...(privateKeyId ? { private_key_id: privateKeyId } : {}),
    token_uri: tokenUri,
  };
}

export function createServiceAccountJwtAssertion(
  key: ServiceAccountKey,
  options: {
    readonly scope: string;
    readonly nowSeconds?: number;
    readonly lifetimeSeconds?: number;
  },
): string {
  const now = Math.floor(options.nowSeconds ?? Date.now() / 1000);
  const lifetime = options.lifetimeSeconds ?? 3600;
  const header: Record<string, string> = {
    alg: "RS256",
    typ: "JWT",
  };
  if (key.private_key_id) {
    header.kid = key.private_key_id;
  }
  const payload = {
    iss: key.client_email,
    scope: options.scope,
    aud: key.token_uri || DEFAULT_GOOGLE_TOKEN_URI,
    iat: now,
    exp: now + lifetime,
  };

  const signingInput = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(JSON.stringify(payload))}`;
  const signer = createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(key.private_key);
  return `${signingInput}.${base64UrlEncode(signature)}`;
}

export function parsePublishCwsArgs(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>> = process.env,
): ParsedPublishCwsArgs {
  let zipPath: string | undefined;
  let publisherId = env.CWS_PUBLISHER_ID?.trim() ?? "";
  let extensionId = env.CWS_EXTENSION_ID?.trim() ?? "";
  let serviceAccountKeyInput =
    env.CWS_SERVICE_ACCOUNT_KEY?.trim() ||
    env.CWS_SERVICE_ACCOUNT_KEY_PATH?.trim() ||
    "";
  let publishTypeRaw = env.CWS_PUBLISH_TYPE?.trim() || "DEFAULT_PUBLISH";
  let uploadOnly = false;
  let statusOnly = false;
  let pollIntervalMs = DEFAULT_POLL_INTERVAL_MS;
  let pollTimeoutMs = DEFAULT_POLL_TIMEOUT_MS;

  for (let i = 0; i < argv.length; i += 1) {
    const original = argv[i];
    let flag = original;
    let inlineValue: string | undefined;
    if (original.startsWith("--") && original.includes("=")) {
      const eq = original.indexOf("=");
      flag = original.slice(0, eq);
      inlineValue = original.slice(eq + 1);
    }

    const takeValue = (): string => {
      if (inlineValue !== undefined) return inlineValue;
      const next = argv[i + 1];
      if (next === undefined) {
        throw new Error(`Missing value for ${flag}`);
      }
      i += 1;
      return next;
    };

    switch (flag) {
      case "--zip":
        zipPath = takeValue().trim();
        if (!zipPath) throw new Error("--zip value must be non-empty");
        break;
      case "--publisher-id":
        publisherId = takeValue().trim();
        break;
      case "--extension-id":
        extensionId = takeValue().trim();
        break;
      case "--service-account-key":
        serviceAccountKeyInput = takeValue().trim();
        break;
      case "--publish-type":
        publishTypeRaw = takeValue().trim();
        break;
      case "--upload-only":
        if (inlineValue !== undefined) {
          throw new Error("--upload-only does not accept a value");
        }
        uploadOnly = true;
        break;
      case "--status":
        if (inlineValue !== undefined) {
          throw new Error("--status does not accept a value");
        }
        statusOnly = true;
        break;
      case "--poll-interval-ms":
        pollIntervalMs = parsePositiveIntegerFlag(flag, takeValue());
        break;
      case "--poll-timeout-ms":
        pollTimeoutMs = parsePositiveIntegerFlag(flag, takeValue());
        break;
      default:
        throw new Error(`Unknown argument: ${original}`);
    }
  }

  if (statusOnly && uploadOnly) {
    throw new Error("--status cannot be combined with --upload-only");
  }
  if (!statusOnly && !zipPath) {
    throw new Error("Missing required --zip <path> (or pass --status)");
  }

  const validPublisherId = assertValidResourceId(
    "--publisher-id / CWS_PUBLISHER_ID",
    publisherId,
  );
  const validExtensionId = assertValidResourceId(
    "--extension-id / CWS_EXTENSION_ID",
    extensionId,
  );
  if (!serviceAccountKeyInput) {
    throw new Error(
      "Missing service account key: set CWS_SERVICE_ACCOUNT_KEY, CWS_SERVICE_ACCOUNT_KEY_PATH, or pass --service-account-key",
    );
  }
  if (!isSupportedPublishType(publishTypeRaw)) {
    throw new Error(
      `Unsupported --publish-type "${publishTypeRaw}": expected one of ${SUPPORTED_PUBLISH_TYPES.join(", ")}`,
    );
  }

  return {
    ...(zipPath !== undefined ? { zipPath } : {}),
    publisherId: validPublisherId,
    extensionId: validExtensionId,
    serviceAccountKeyInput,
    publishType: publishTypeRaw,
    uploadOnly,
    statusOnly,
    pollIntervalMs,
    pollTimeoutMs,
  };
}

async function readResponseBody(res: Response): Promise<string> {
  try {
    return (await res.text()).trim();
  } catch {
    return "";
  }
}

function parseJsonResponse<T>(label: string, body: string): T {
  if (!body) {
    throw new Error(`${label} returned an empty response body`);
  }
  try {
    return JSON.parse(body) as T;
  } catch (err) {
    throw new Error(
      `${label} returned invalid JSON (${err instanceof Error ? err.message : String(err)}): ${body.slice(0, 400)}`,
    );
  }
}

export async function exchangeServiceAccountAccessToken(
  key: ServiceAccountKey,
  scope: string,
  deps: PublishCwsDeps = {},
): Promise<string> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const assertion = createServiceAccountJwtAssertion(key, {
    scope,
    nowSeconds: deps.nowSeconds?.(),
  });
  const tokenUri = key.token_uri || DEFAULT_GOOGLE_TOKEN_URI;
  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion,
  });

  const res = await fetchImpl(tokenUri, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });
  const raw = await readResponseBody(res);
  if (!res.ok) {
    throw new Error(
      `Google OAuth token exchange failed (HTTP ${res.status}): ${raw || res.statusText}`,
    );
  }
  const parsed = parseJsonResponse<{ access_token?: unknown }>(
    "Google OAuth token exchange",
    raw,
  );
  if (typeof parsed.access_token !== "string" || !parsed.access_token.trim()) {
    throw new Error(
      "Google OAuth token exchange succeeded without an access_token",
    );
  }
  return parsed.access_token;
}

export async function fetchCwsItemStatus(
  fetchStatusUrl: string,
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<CwsFetchStatusResponse> {
  const res = await fetchImpl(fetchStatusUrl, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  const raw = await readResponseBody(res);
  if (!res.ok) {
    throw new Error(
      `Chrome Web Store fetchStatus failed (HTTP ${res.status}): ${raw || res.statusText}`,
    );
  }
  return parseJsonResponse<CwsFetchStatusResponse>(
    "Chrome Web Store fetchStatus",
    raw,
  );
}

export async function publishChromeWebStore(
  args: ParsedPublishCwsArgs,
  deps: PublishCwsDeps = {},
): Promise<PublishCwsResult> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const sleepImpl =
    deps.sleepImpl ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const readFileBytes =
    deps.readFileBytes ??
    ((filePath: string) => new Uint8Array(readFileSync(filePath)));

  const key = parseServiceAccountKey(args.serviceAccountKeyInput);
  const urls = buildCwsEndpointUrls(args.publisherId, args.extensionId);
  const scope = args.statusOnly ? CWS_READONLY_SCOPE : CWS_WRITE_SCOPE;
  const accessToken = await exchangeServiceAccountAccessToken(key, scope, deps);

  if (args.statusOnly) {
    const status = await fetchCwsItemStatus(
      urls.fetchStatusUrl,
      accessToken,
      fetchImpl,
    );
    return {
      mode: "status",
      publisherId: args.publisherId,
      extensionId: args.extensionId,
      status,
    };
  }

  const zipPath = args.zipPath;
  if (!zipPath) {
    throw new Error("Missing required --zip <path>");
  }
  const zipBytes = readFileBytes(zipPath);
  if (zipBytes.byteLength === 0) {
    throw new Error(`ZIP archive is empty: ${zipPath}`);
  }

  const uploadRes = await fetchImpl(urls.uploadUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/zip",
    },
    body: zipBytes,
  });
  const uploadRaw = await readResponseBody(uploadRes);
  if (!uploadRes.ok) {
    throw new Error(
      `Chrome Web Store upload failed (HTTP ${uploadRes.status}): ${uploadRaw || uploadRes.statusText}`,
    );
  }

  const upload = parseJsonResponse<CwsUploadResponse>(
    "Chrome Web Store upload",
    uploadRaw,
  );
  let uploadState = upload.uploadState ?? "UPLOAD_STATE_UNSPECIFIED";

  if (uploadState === "IN_PROGRESS") {
    let elapsedMs = 0;
    while (uploadState === "IN_PROGRESS") {
      if (elapsedMs >= args.pollTimeoutMs) {
        throw new Error(
          `Timed out waiting for Chrome Web Store async upload processing after ${args.pollTimeoutMs} ms`,
        );
      }
      await sleepImpl(args.pollIntervalMs);
      elapsedMs += args.pollIntervalMs;
      const polled = await fetchCwsItemStatus(
        urls.fetchStatusUrl,
        accessToken,
        fetchImpl,
      );
      uploadState = polled.lastAsyncUploadState ?? "UPLOAD_STATE_UNSPECIFIED";
    }
  }

  if (uploadState !== "SUCCEEDED") {
    throw new Error(
      `Chrome Web Store upload did not succeed (uploadState=${uploadState}): ${uploadRaw}`,
    );
  }

  if (args.uploadOnly) {
    return {
      mode: "upload",
      publisherId: args.publisherId,
      extensionId: args.extensionId,
      upload: { ...upload, uploadState },
    };
  }

  const publishRes = await fetchImpl(urls.publishUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ publishType: args.publishType }),
  });
  const publishRaw = await readResponseBody(publishRes);
  if (!publishRes.ok) {
    throw new Error(
      `Chrome Web Store publish failed (HTTP ${publishRes.status}): ${publishRaw || publishRes.statusText}`,
    );
  }

  const publish = parseJsonResponse<CwsPublishResponse>(
    "Chrome Web Store publish",
    publishRaw,
  );
  return {
    mode: "publish",
    publisherId: args.publisherId,
    extensionId: args.extensionId,
    upload: { ...upload, uploadState },
    publish,
  };
}

export async function main(
  argv: readonly string[] = Bun.argv.slice(2),
): Promise<void> {
  const parsed = parsePublishCwsArgs(argv);
  const result = await publishChromeWebStore(parsed);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

if (import.meta.main) {
  try {
    await main();
  } catch (err) {
    process.stderr.write(
      `${err instanceof Error ? err.message : String(err)}\n`,
    );
    process.exit(1);
  }
}
