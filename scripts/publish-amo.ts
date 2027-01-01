import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

export const AMO_API_ORIGIN = "https://addons.mozilla.org";
export const SUPPORTED_AMO_CHANNELS = ["listed", "unlisted"] as const;
export type AmoChannel = (typeof SUPPORTED_AMO_CHANNELS)[number];

export const DEFAULT_AMO_POLL_INTERVAL_MS = 5_000;
export const DEFAULT_AMO_POLL_TIMEOUT_MS = 300_000;
export const DEFAULT_AMO_JWT_CLOCK_SKEW_SECONDS = 30;
export const DEFAULT_AMO_JWT_LIFETIME_SECONDS = 180;
export const MAX_AMO_JWT_TTL_SECONDS = 300;
export const DEFAULT_AMO_RELEASE_NOTES_LOCALE = "en-US";
export const ALLOWED_AMO_SOURCE_EXTENSIONS = [
  ".zip",
  ".tar.gz",
  ".tgz",
  ".tar.bz2",
] as const;

export interface ParsedPublishAmoArgs {
  readonly zipPath?: string;
  readonly sourcePath?: string;
  readonly addonId: string;
  readonly jwtIssuer: string;
  readonly jwtSecret: string;
  readonly channel: AmoChannel;
  readonly license?: string;
  readonly approvalNotes?: string;
  readonly approvalNotesFile?: string;
  readonly releaseNotes?: string;
  readonly releaseNotesFile?: string;
  readonly releaseNotesLocale: string;
  readonly uploadOnly: boolean;
  readonly statusOnly: boolean;
  readonly pollIntervalMs: number;
  readonly pollTimeoutMs: number;
}

export interface AmoEndpointUrls {
  readonly addonUrl: string;
  readonly uploadCreateUrl: string;
  readonly uploadDetailUrl: (uuid: string, addonRef?: string) => string;
  readonly versionsUrl: string;
  readonly versionDetailUrl: (versionId: string | number) => string;
}

export interface AmoValidationMessage {
  readonly type?: string;
  readonly id?: ReadonlyArray<string>;
  readonly message?: string;
  readonly description?: ReadonlyArray<string>;
  readonly file?: string;
}

export interface AmoValidationReport {
  readonly errors?: number;
  readonly warnings?: number;
  readonly notices?: number;
  readonly messages?: ReadonlyArray<AmoValidationMessage>;
}

export interface AmoUploadResponse {
  readonly uuid: string;
  readonly channel?: string;
  readonly processed?: boolean;
  readonly submitted?: boolean;
  readonly valid?: boolean;
  readonly version?: string | null;
  readonly validation?: AmoValidationReport | null;
}

export interface AmoVersionResponse {
  readonly id?: number;
  readonly version?: string;
  readonly channel?: string;
  readonly edit_url?: string;
  readonly release_notes?: Readonly<Record<string, string>> | null;
  readonly source?: string | null;
}

export interface AmoAddonStatusResponse {
  readonly id?: number;
  readonly guid?: string;
  readonly slug?: string;
  readonly status?: string;
  readonly current_version?: {
    readonly id?: number;
    readonly version?: string;
    readonly channel?: string;
  } | null;
}

export interface PublishAmoResult {
  readonly mode: "status" | "upload" | "publish";
  readonly addonId: string;
  readonly channel?: AmoChannel;
  readonly status?: AmoAddonStatusResponse;
  readonly upload?: AmoUploadResponse;
  readonly version?: AmoVersionResponse;
  readonly releaseNotesUpdated?: boolean;
}

export interface PublishAmoDeps {
  readonly fetchImpl?: typeof fetch;
  readonly sleepImpl?: (ms: number) => Promise<void>;
  readonly nowSeconds?: () => number;
  readonly randomId?: () => string;
  readonly readFileBytes?: (filePath: string) => Uint8Array;
  readonly readTextFile?: (filePath: string) => string;
}

function base64UrlEncode(input: string | Buffer): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function isSupportedChannel(value: string): value is AmoChannel {
  return (SUPPORTED_AMO_CHANNELS as readonly string[]).includes(value);
}

function assertValidAmoAddonId(label: string, value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error(`Missing required ${label}`);
  }
  if (trimmed.includes("..") || /[\\/]/.test(trimmed)) {
    throw new Error(
      `Invalid ${label} "${trimmed}": disallowed path characters`,
    );
  }
  if (!/^(?:\{[0-9A-Fa-f-]{36}\}|[A-Za-z0-9._@+-]+)$/.test(trimmed)) {
    throw new Error(
      `Invalid ${label} "${trimmed}": expected Gecko add-on ID, slug, numeric ID, or {uuid}`,
    );
  }
  return trimmed;
}

function assertValidUploadUuid(uuid: string): string {
  const trimmed = uuid.trim();
  if (!trimmed || !/^[A-Za-z0-9-]+$/.test(trimmed)) {
    throw new Error(`Invalid AMO upload UUID "${trimmed}"`);
  }
  return trimmed;
}

function assertValidSourceArchivePath(sourcePath: string): string {
  const trimmed = sourcePath.trim();
  if (!trimmed) {
    throw new Error("--source value must be non-empty");
  }
  const lower = trimmed.toLowerCase();
  const hasAllowedExt = ALLOWED_AMO_SOURCE_EXTENSIONS.some((ext) =>
    lower.endsWith(ext),
  );
  if (!hasAllowedExt) {
    throw new Error(
      `Unsupported --source archive format "${trimmed}": expected one of ${ALLOWED_AMO_SOURCE_EXTENSIONS.join(", ")}`,
    );
  }
  return trimmed;
}

function inferArchiveMimeType(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".zip") || lower.endsWith(".xpi")) {
    return "application/zip";
  }
  if (lower.endsWith(".tar.gz") || lower.endsWith(".tgz")) {
    return "application/gzip";
  }
  if (lower.endsWith(".tar.bz2")) {
    return "application/x-bzip2";
  }
  return "application/octet-stream";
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

function redactAmoSecrets(
  text: string,
  secrets: ReadonlyArray<string>,
): string {
  let out = text;
  for (const secret of secrets) {
    if (!secret) continue;
    out = out.split(secret).join("[REDACTED]");
    const encoded = encodeURIComponent(secret);
    if (encoded !== secret) {
      out = out.split(encoded).join("[REDACTED]");
    }
  }
  return out;
}

function assertValidAmoIdOrSlug(value: string): string {
  const trimmed = value.trim();
  if (
    !trimmed ||
    trimmed.includes("..") ||
    !/^[A-Za-z0-9._-]+$/.test(trimmed)
  ) {
    throw new Error(
      `Invalid AMO add-on ID or slug "${trimmed}": expected numeric ID or slug (not GUID)`,
    );
  }
  return trimmed;
}

function resolveAddonCheckRef(
  addonId: string,
  status: AmoAddonStatusResponse,
): string {
  if (
    typeof status.id === "number" &&
    Number.isSafeInteger(status.id) &&
    status.id > 0
  ) {
    return String(status.id);
  }
  if (typeof status.slug === "string" && status.slug.trim()) {
    return assertValidAmoIdOrSlug(status.slug);
  }
  throw new Error(
    `Mozilla AMO add-on lookup for "${addonId}" returned neither a valid numeric id nor slug`,
  );
}

export function buildAmoEndpointUrls(addonId: string): AmoEndpointUrls {
  const id = assertValidAmoAddonId("add-on ID", addonId);
  const encodedAddon = encodeURIComponent(id);
  const addonBase = `${AMO_API_ORIGIN}/api/v5/addons/addon/${encodedAddon}`;
  return {
    addonUrl: `${addonBase}/`,
    uploadCreateUrl: `${AMO_API_ORIGIN}/api/v5/addons/upload/`,
    uploadDetailUrl: (uuid: string, addonRef?: string) => {
      const validUuid = assertValidUploadUuid(uuid);
      const base = `${AMO_API_ORIGIN}/api/v5/addons/upload/${encodeURIComponent(validUuid)}/`;
      if (addonRef === undefined || addonRef === "") {
        return base;
      }
      const validRef = assertValidAmoIdOrSlug(addonRef);
      return `${base}?full_check=true&addon=${encodeURIComponent(validRef)}`;
    },
    versionsUrl: `${addonBase}/versions/`,
    versionDetailUrl: (versionId: string | number) => {
      const raw = String(versionId).trim();
      if (!/^[A-Za-z0-9._-]+$/.test(raw)) {
        throw new Error(`Invalid AMO version ID "${raw}"`);
      }
      return `${addonBase}/versions/${encodeURIComponent(raw)}/`;
    },
  };
}

export function createAmoJwtToken(options: {
  readonly issuer: string;
  readonly secret: string;
  readonly nowSeconds?: number;
  readonly jti?: string;
  readonly clockSkewSeconds?: number;
  readonly lifetimeSeconds?: number;
}): string {
  const issuer = options.issuer.trim();
  const secret = options.secret.trim();
  if (!issuer) throw new Error("Missing AMO JWT issuer");
  if (!secret) throw new Error("Missing AMO JWT secret");

  const now = Math.floor(options.nowSeconds ?? Date.now() / 1000);
  const clockSkew = Math.max(
    0,
    options.clockSkewSeconds ?? DEFAULT_AMO_JWT_CLOCK_SKEW_SECONDS,
  );
  const lifetime = options.lifetimeSeconds ?? DEFAULT_AMO_JWT_LIFETIME_SECONDS;
  const iat = now - clockSkew;
  const exp = now + lifetime;
  if (lifetime <= 0 || exp - iat > MAX_AMO_JWT_TTL_SECONDS) {
    throw new Error(
      `Invalid AMO JWT lifetime: exp - iat (${exp - iat}s) must be between 1 and ${MAX_AMO_JWT_TTL_SECONDS}s`,
    );
  }

  const header = {
    alg: "HS256",
    typ: "JWT",
  };
  const payload = {
    iss: issuer,
    jti: options.jti ?? randomUUID(),
    iat,
    exp,
  };
  const signingInput = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(JSON.stringify(payload))}`;
  const signature = createHmac("sha256", secret).update(signingInput).digest();
  return `${signingInput}.${base64UrlEncode(signature)}`;
}

export function parsePublishAmoArgs(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>> = process.env,
): ParsedPublishAmoArgs {
  let zipPath: string | undefined;
  let sourcePath: string | undefined;
  let addonId = env.AMO_ADDON_ID?.trim() ?? "";
  let jwtIssuer = env.AMO_JWT_ISSUER?.trim() ?? "";
  let jwtSecret = env.AMO_JWT_SECRET?.trim() ?? "";
  let channelRaw = env.AMO_CHANNEL?.trim() || "listed";
  let license = env.AMO_LICENSE?.trim() || undefined;
  let approvalNotes: string | undefined;
  let approvalNotesFile: string | undefined;
  let releaseNotes: string | undefined;
  let releaseNotesFile: string | undefined;
  let releaseNotesLocale = DEFAULT_AMO_RELEASE_NOTES_LOCALE;
  let uploadOnly = false;
  let statusOnly = false;
  let pollIntervalMs = DEFAULT_AMO_POLL_INTERVAL_MS;
  let pollTimeoutMs = DEFAULT_AMO_POLL_TIMEOUT_MS;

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
      case "--source":
        sourcePath = assertValidSourceArchivePath(takeValue());
        break;
      case "--addon-id":
        addonId = takeValue().trim();
        break;
      case "--jwt-issuer":
        jwtIssuer = takeValue().trim();
        break;
      case "--jwt-secret":
        jwtSecret = takeValue().trim();
        break;
      case "--channel":
        channelRaw = takeValue().trim();
        break;
      case "--license":
        license = takeValue().trim() || undefined;
        break;
      case "--approval-notes":
        approvalNotes = takeValue().trim();
        approvalNotesFile = undefined;
        break;
      case "--approval-notes-file":
        approvalNotesFile = takeValue().trim();
        if (!approvalNotesFile) {
          throw new Error("--approval-notes-file value must be non-empty");
        }
        approvalNotes = undefined;
        break;
      case "--release-notes":
        releaseNotes = takeValue().trim();
        releaseNotesFile = undefined;
        break;
      case "--release-notes-file":
        releaseNotesFile = takeValue().trim();
        if (!releaseNotesFile) {
          throw new Error("--release-notes-file value must be non-empty");
        }
        releaseNotes = undefined;
        break;
      case "--release-notes-locale":
        releaseNotesLocale = takeValue().trim();
        if (!releaseNotesLocale) {
          throw new Error("--release-notes-locale value must be non-empty");
        }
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
  if (!isSupportedChannel(channelRaw)) {
    throw new Error(
      `Unsupported --channel "${channelRaw}": expected one of ${SUPPORTED_AMO_CHANNELS.join(", ")}`,
    );
  }

  const validAddonId = assertValidAmoAddonId(
    "--addon-id / AMO_ADDON_ID",
    addonId,
  );
  if (!jwtIssuer) {
    throw new Error(
      "Missing AMO JWT issuer: set AMO_JWT_ISSUER or pass --jwt-issuer",
    );
  }
  if (!jwtSecret) {
    throw new Error(
      "Missing AMO JWT secret: set AMO_JWT_SECRET or pass --jwt-secret",
    );
  }

  return {
    ...(zipPath !== undefined ? { zipPath } : {}),
    ...(sourcePath !== undefined ? { sourcePath } : {}),
    addonId: validAddonId,
    jwtIssuer,
    jwtSecret,
    channel: channelRaw,
    ...(license ? { license } : {}),
    ...(approvalNotes ? { approvalNotes } : {}),
    ...(approvalNotesFile ? { approvalNotesFile } : {}),
    ...(releaseNotes ? { releaseNotes } : {}),
    ...(releaseNotesFile ? { releaseNotesFile } : {}),
    releaseNotesLocale,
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

function parseJsonResponse<T>(
  label: string,
  body: string,
  secrets: ReadonlyArray<string>,
): T {
  if (!body) {
    throw new Error(`${label} returned an empty response body`);
  }
  try {
    return JSON.parse(body) as T;
  } catch (err) {
    throw new Error(
      `${label} returned invalid JSON (${err instanceof Error ? err.message : String(err)}): ${redactAmoSecrets(body.slice(0, 400), secrets)}`,
    );
  }
}

function formatValidationFailure(upload: AmoUploadResponse): string {
  const report = upload.validation;
  const errorCount = report?.errors ?? 0;
  const warningCount = report?.warnings ?? 0;
  const messages = (report?.messages ?? [])
    .filter((entry) => entry.type === "error")
    .slice(0, 5)
    .map((entry) => {
      const code = entry.id?.join("/") ?? "error";
      const file = entry.file ? ` (${entry.file})` : "";
      return `[${code}]${file} ${entry.message ?? ""}`.trim();
    });
  const detail = messages.length > 0 ? `: ${messages.join("; ")}` : "";
  return `Mozilla AMO upload validation failed (uuid=${upload.uuid}, errors=${errorCount}, warnings=${warningCount})${detail}`;
}

function makeAuthHeader(
  args: ParsedPublishAmoArgs,
  deps: PublishAmoDeps,
): { header: string; token: string } {
  const token = createAmoJwtToken({
    issuer: args.jwtIssuer,
    secret: args.jwtSecret,
    nowSeconds: deps.nowSeconds?.(),
    jti: deps.randomId?.(),
  });
  return { header: `JWT ${token}`, token };
}

async function fetchAmoAddonStatus(
  addonUrl: string,
  args: ParsedPublishAmoArgs,
  deps: PublishAmoDeps,
  fetchImpl: typeof fetch,
): Promise<AmoAddonStatusResponse> {
  const auth = makeAuthHeader(args, deps);
  const secrets = [args.jwtSecret, auth.token];
  const res = await fetchImpl(addonUrl, {
    method: "GET",
    headers: { Authorization: auth.header },
  });
  const raw = await readResponseBody(res);
  if (!res.ok) {
    throw new Error(
      `Mozilla AMO status check failed (HTTP ${res.status}): ${redactAmoSecrets(raw || res.statusText, secrets)}`,
    );
  }
  return parseJsonResponse<AmoAddonStatusResponse>(
    "Mozilla AMO status check",
    raw,
    secrets,
  );
}

export async function publishAmoAddon(
  args: ParsedPublishAmoArgs,
  deps: PublishAmoDeps = {},
): Promise<PublishAmoResult> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const sleepImpl =
    deps.sleepImpl ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const readFileBytes =
    deps.readFileBytes ??
    ((filePath: string) => new Uint8Array(readFileSync(filePath)));
  const readTextFile =
    deps.readTextFile ?? ((filePath: string) => readFileSync(filePath, "utf8"));

  const urls = buildAmoEndpointUrls(args.addonId);

  if (args.statusOnly) {
    const status = await fetchAmoAddonStatus(
      urls.addonUrl,
      args,
      deps,
      fetchImpl,
    );
    return {
      mode: "status",
      addonId: args.addonId,
      status,
    };
  }

  // AMO's upload detail `?full_check=true&addon=` endpoint calls `id_or_slug()`,
  // which rejects Gecko GUIDs with HTTP 404. Resolve the canonical numeric ID
  // (or slug) upfront before creating a temporary upload.
  const checkAddonRef = args.uploadOnly
    ? undefined
    : resolveAddonCheckRef(
        args.addonId,
        await fetchAmoAddonStatus(urls.addonUrl, args, deps, fetchImpl),
      );

  const zipPath = args.zipPath;
  if (!zipPath) {
    throw new Error("Missing required --zip <path>");
  }
  const zipBytes = readFileBytes(zipPath);
  if (zipBytes.byteLength === 0) {
    throw new Error(`ZIP archive is empty: ${zipPath}`);
  }

  const uploadForm = new FormData();
  uploadForm.set(
    "upload",
    new Blob([new Uint8Array(zipBytes)], {
      type: inferArchiveMimeType(zipPath),
    }),
    path.basename(zipPath),
  );
  uploadForm.set("channel", args.channel);

  const uploadAuth = makeAuthHeader(args, deps);
  const uploadSecrets = [args.jwtSecret, uploadAuth.token];
  const uploadRes = await fetchImpl(urls.uploadCreateUrl, {
    method: "POST",
    headers: { Authorization: uploadAuth.header },
    body: uploadForm,
  });
  const uploadRaw = await readResponseBody(uploadRes);
  if (!uploadRes.ok) {
    throw new Error(
      `Mozilla AMO package upload failed (HTTP ${uploadRes.status}): ${redactAmoSecrets(uploadRaw || uploadRes.statusText, uploadSecrets)}`,
    );
  }
  let upload = parseJsonResponse<AmoUploadResponse>(
    "Mozilla AMO package upload",
    uploadRaw,
    uploadSecrets,
  );
  if (!upload.uuid) {
    throw new Error("Mozilla AMO package upload response is missing uuid");
  }

  const detailUrl = urls.uploadDetailUrl(upload.uuid, checkAddonRef);
  let elapsedMs = 0;
  while (!upload.processed) {
    if (elapsedMs >= args.pollTimeoutMs) {
      throw new Error(
        `Timed out waiting for Mozilla AMO upload validation after ${args.pollTimeoutMs} ms (uuid=${upload.uuid})`,
      );
    }
    await sleepImpl(args.pollIntervalMs);
    elapsedMs += args.pollIntervalMs;
    const pollAuth = makeAuthHeader(args, deps);
    const pollSecrets = [args.jwtSecret, pollAuth.token];
    const pollRes = await fetchImpl(detailUrl, {
      method: "GET",
      headers: { Authorization: pollAuth.header },
    });
    const pollRaw = await readResponseBody(pollRes);
    if (!pollRes.ok) {
      throw new Error(
        `Mozilla AMO upload validation check failed (HTTP ${pollRes.status}): ${redactAmoSecrets(pollRaw || pollRes.statusText, pollSecrets)}`,
      );
    }
    upload = parseJsonResponse<AmoUploadResponse>(
      "Mozilla AMO upload validation check",
      pollRaw,
      pollSecrets,
    );
  }

  if (!upload.valid) {
    throw new Error(formatValidationFailure(upload));
  }

  if (args.uploadOnly) {
    return {
      mode: "upload",
      addonId: args.addonId,
      channel: args.channel,
      upload,
    };
  }

  const approvalNotes = args.approvalNotesFile
    ? readTextFile(args.approvalNotesFile).trim()
    : (args.approvalNotes ?? "");
  const releaseNotes = args.releaseNotesFile
    ? readTextFile(args.releaseNotesFile).trim()
    : (args.releaseNotes ?? "");

  const versionForm = new FormData();
  versionForm.set("upload", upload.uuid);
  if (args.sourcePath) {
    const sourceBytes = readFileBytes(args.sourcePath);
    if (sourceBytes.byteLength === 0) {
      throw new Error(`Source archive is empty: ${args.sourcePath}`);
    }
    versionForm.set(
      "source",
      new Blob([new Uint8Array(sourceBytes)], {
        type: inferArchiveMimeType(args.sourcePath),
      }),
      path.basename(args.sourcePath),
    );
  }
  if (args.license) {
    versionForm.set("license", args.license);
  }
  if (approvalNotes) {
    versionForm.set("approval_notes", approvalNotes);
  }

  const createAuth = makeAuthHeader(args, deps);
  const createSecrets = [args.jwtSecret, createAuth.token];
  const createRes = await fetchImpl(urls.versionsUrl, {
    method: "POST",
    headers: { Authorization: createAuth.header },
    body: versionForm,
  });
  const createRaw = await readResponseBody(createRes);
  if (!createRes.ok) {
    throw new Error(
      `Mozilla AMO version creation failed (HTTP ${createRes.status}): ${redactAmoSecrets(createRaw || createRes.statusText, createSecrets)}`,
    );
  }
  let version = parseJsonResponse<AmoVersionResponse>(
    "Mozilla AMO version creation",
    createRaw,
    createSecrets,
  );

  let releaseNotesUpdated = false;
  if (releaseNotes) {
    if (version.id === undefined || version.id === null) {
      throw new Error(
        "Mozilla AMO version creation succeeded without an id; cannot attach release_notes",
      );
    }
    const patchAuth = makeAuthHeader(args, deps);
    const patchSecrets = [args.jwtSecret, patchAuth.token];
    const patchRes = await fetchImpl(urls.versionDetailUrl(version.id), {
      method: "PATCH",
      headers: {
        Authorization: patchAuth.header,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        release_notes: { [args.releaseNotesLocale]: releaseNotes },
      }),
    });
    const patchRaw = await readResponseBody(patchRes);
    if (!patchRes.ok) {
      throw new Error(
        `Mozilla AMO release_notes update failed (HTTP ${patchRes.status}): ${redactAmoSecrets(patchRaw || patchRes.statusText, patchSecrets)}`,
      );
    }
    version = parseJsonResponse<AmoVersionResponse>(
      "Mozilla AMO release_notes update",
      patchRaw,
      patchSecrets,
    );
    releaseNotesUpdated = true;
  }

  return {
    mode: "publish",
    addonId: args.addonId,
    channel: args.channel,
    upload,
    version,
    releaseNotesUpdated,
  };
}

export async function main(
  argv: readonly string[] = Bun.argv.slice(2),
): Promise<void> {
  const parsed = parsePublishAmoArgs(argv);
  const result = await publishAmoAddon(parsed);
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
