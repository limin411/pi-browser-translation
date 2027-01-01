import { readFileSync } from "node:fs";

export const EDGE_API_ORIGIN = "https://api.addons.microsoftedge.microsoft.com";
export const DEFAULT_EDGE_POLL_INTERVAL_MS = 5_000;
export const DEFAULT_EDGE_POLL_TIMEOUT_MS = 300_000;
export const SUPPORTED_EDGE_OPERATION_KINDS = ["upload", "publish"] as const;
export type EdgeOperationKind = (typeof SUPPORTED_EDGE_OPERATION_KINDS)[number];

export interface ParsedPublishEdgeArgs {
  readonly zipPath?: string;
  readonly productId: string;
  readonly clientId: string;
  readonly apiKey: string;
  readonly notes?: string;
  readonly notesFile?: string;
  readonly uploadOnly: boolean;
  readonly statusOnly: boolean;
  readonly operationId?: string;
  readonly operationKind: EdgeOperationKind;
  readonly pollIntervalMs: number;
  readonly pollTimeoutMs: number;
}

export interface EdgeEndpointUrls {
  readonly uploadUrl: string;
  readonly publishUrl: string;
  readonly uploadOperationUrl: (operationId: string) => string;
  readonly publishOperationUrl: (operationId: string) => string;
}

export interface EdgeOperationError {
  readonly message?: string;
  readonly errorCode?: string;
}

export interface EdgeOperationResponse {
  readonly id?: string;
  readonly createdTime?: string;
  readonly lastUpdatedTime?: string;
  readonly status?: string;
  readonly message?: string | null;
  readonly errorCode?: string | null;
  readonly errors?: ReadonlyArray<EdgeOperationError> | null;
}

export interface PublishEdgeResult {
  readonly mode: "status" | "upload" | "publish";
  readonly productId: string;
  readonly operationKind?: EdgeOperationKind;
  readonly uploadOperation?: EdgeOperationResponse;
  readonly publishOperation?: EdgeOperationResponse;
  readonly status?: EdgeOperationResponse;
}

export interface PublishEdgeDeps {
  readonly fetchImpl?: typeof fetch;
  readonly sleepImpl?: (ms: number) => Promise<void>;
  readonly readFileBytes?: (filePath: string) => Uint8Array;
  readonly readTextFile?: (filePath: string) => string;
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

function isSupportedOperationKind(value: string): value is EdgeOperationKind {
  return (SUPPORTED_EDGE_OPERATION_KINDS as readonly string[]).includes(value);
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

function redactEdgeSecrets(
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

function buildEdgeAuthHeaders(
  clientId: string,
  apiKey: string,
  extra: Readonly<Record<string, string>> = {},
): Record<string, string> {
  return {
    Authorization: `ApiKey ${apiKey}`,
    "X-ClientID": clientId,
    ...extra,
  };
}

export function buildEdgeEndpointUrls(productId: string): EdgeEndpointUrls {
  const id = assertValidResourceId("product ID", productId);
  const base = `${EDGE_API_ORIGIN}/v1/products/${encodeURIComponent(id)}/submissions`;
  return {
    uploadUrl: `${base}/draft/package`,
    publishUrl: base,
    uploadOperationUrl: (operationId: string) => {
      const opId = assertValidResourceId("operation ID", operationId);
      return `${base}/draft/package/operations/${encodeURIComponent(opId)}`;
    },
    publishOperationUrl: (operationId: string) => {
      const opId = assertValidResourceId("operation ID", operationId);
      return `${base}/operations/${encodeURIComponent(opId)}`;
    },
  };
}

export function extractEdgeOperationId(
  locationHeader: string | null | undefined,
): string {
  const raw = locationHeader?.trim() ?? "";
  if (!raw) {
    throw new Error(
      "Microsoft Edge Add-ons API response is missing a Location header with operation ID",
    );
  }
  const withoutQuery = raw.split(/[?#]/, 1)[0] ?? "";
  const trimmedPath = withoutQuery.replace(/\/+$/, "");
  const lastSegment = trimmedPath.includes("/")
    ? trimmedPath.slice(trimmedPath.lastIndexOf("/") + 1)
    : trimmedPath;
  return assertValidResourceId("operation ID", lastSegment);
}

export function parsePublishEdgeArgs(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>> = process.env,
): ParsedPublishEdgeArgs {
  let zipPath: string | undefined;
  let productId = env.EDGE_PRODUCT_ID?.trim() ?? "";
  let clientId = env.EDGE_CLIENT_ID?.trim() ?? "";
  let apiKey = env.EDGE_API_KEY?.trim() ?? "";
  let notes = env.EDGE_CERTIFICATION_NOTES?.trim() || undefined;
  let notesFile = env.EDGE_CERTIFICATION_NOTES_FILE?.trim() || undefined;
  let uploadOnly = false;
  let statusOnly = false;
  let operationId: string | undefined;
  let operationKindRaw = "publish";
  let pollIntervalMs = DEFAULT_EDGE_POLL_INTERVAL_MS;
  let pollTimeoutMs = DEFAULT_EDGE_POLL_TIMEOUT_MS;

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
      case "--product-id":
        productId = takeValue().trim();
        break;
      case "--client-id":
        clientId = takeValue().trim();
        break;
      case "--api-key":
        apiKey = takeValue().trim();
        break;
      case "--notes":
        notes = takeValue().trim();
        notesFile = undefined;
        break;
      case "--notes-file":
        notesFile = takeValue().trim();
        if (!notesFile) throw new Error("--notes-file value must be non-empty");
        notes = undefined;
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
      case "--operation-id":
        operationId = takeValue().trim();
        break;
      case "--operation-kind":
        operationKindRaw = takeValue().trim();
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
  if (!isSupportedOperationKind(operationKindRaw)) {
    throw new Error(
      `Unsupported --operation-kind "${operationKindRaw}": expected one of ${SUPPORTED_EDGE_OPERATION_KINDS.join(", ")}`,
    );
  }
  if (statusOnly && !operationId) {
    throw new Error("Missing required --operation-id when using --status");
  }
  if (!statusOnly && !zipPath) {
    throw new Error("Missing required --zip <path> (or pass --status)");
  }

  const validProductId = assertValidResourceId(
    "--product-id / EDGE_PRODUCT_ID",
    productId,
  );
  const validClientId = assertValidResourceId(
    "--client-id / EDGE_CLIENT_ID",
    clientId,
  );
  if (!apiKey) {
    throw new Error(
      "Missing Edge Add-ons API key: set EDGE_API_KEY or pass --api-key",
    );
  }
  const validOperationId =
    operationId !== undefined
      ? assertValidResourceId("--operation-id", operationId)
      : undefined;

  return {
    ...(zipPath !== undefined ? { zipPath } : {}),
    productId: validProductId,
    clientId: validClientId,
    apiKey,
    ...(notes ? { notes } : {}),
    ...(notesFile ? { notesFile } : {}),
    uploadOnly,
    statusOnly,
    ...(validOperationId !== undefined
      ? { operationId: validOperationId }
      : {}),
    operationKind: operationKindRaw,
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
      `${label} returned invalid JSON (${err instanceof Error ? err.message : String(err)}): ${redactEdgeSecrets(body.slice(0, 400), secrets)}`,
    );
  }
}

function formatOperationFailure(
  label: string,
  op: EdgeOperationResponse,
  secrets: ReadonlyArray<string>,
): string {
  const parts: string[] = [
    `${label} failed (status=${op.status ?? "Unknown"})`,
  ];
  if (op.errorCode) {
    parts.push(`errorCode=${op.errorCode}`);
  }
  if (op.message) {
    parts.push(`message=${op.message}`);
  }
  if (op.errors && op.errors.length > 0) {
    const details = op.errors
      .map((entry) =>
        [entry.errorCode, entry.message].filter(Boolean).join(": "),
      )
      .filter(Boolean)
      .join("; ");
    if (details) {
      parts.push(`errors=[${details}]`);
    }
  }
  if (
    op.errorCode === "InProgressSubmission" ||
    op.errors?.some((e) => e.errorCode === "InProgressSubmission")
  ) {
    parts.push(
      "Another Edge Add-ons submission is already in review; wait for it to finish before submitting again.",
    );
  }
  return redactEdgeSecrets(parts.join(" "), secrets);
}

export async function fetchEdgeOperationStatus(
  operationUrl: string,
  clientId: string,
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<EdgeOperationResponse> {
  const secrets = [apiKey];
  const res = await fetchImpl(operationUrl, {
    method: "GET",
    headers: buildEdgeAuthHeaders(clientId, apiKey),
  });
  const raw = await readResponseBody(res);
  if (!res.ok) {
    throw new Error(
      `Microsoft Edge Add-ons operation status failed (HTTP ${res.status}): ${redactEdgeSecrets(raw || res.statusText, secrets)}`,
    );
  }
  return parseJsonResponse<EdgeOperationResponse>(
    "Microsoft Edge Add-ons operation status",
    raw,
    secrets,
  );
}

async function pollEdgeOperation(
  label: string,
  operationUrl: string,
  args: ParsedPublishEdgeArgs,
  fetchImpl: typeof fetch,
  sleepImpl: (ms: number) => Promise<void>,
): Promise<EdgeOperationResponse> {
  const secrets = [args.apiKey];
  let elapsedMs = 0;
  while (true) {
    const op = await fetchEdgeOperationStatus(
      operationUrl,
      args.clientId,
      args.apiKey,
      fetchImpl,
    );
    const status = op.status ?? "Unknown";
    if (status === "Succeeded") {
      return op;
    }
    if (status !== "InProgress") {
      throw new Error(formatOperationFailure(label, op, secrets));
    }
    if (elapsedMs >= args.pollTimeoutMs) {
      throw new Error(
        `Timed out waiting for ${label} after ${args.pollTimeoutMs} ms (last status=${status})`,
      );
    }
    await sleepImpl(args.pollIntervalMs);
    elapsedMs += args.pollIntervalMs;
  }
}

export async function publishEdgeAddons(
  args: ParsedPublishEdgeArgs,
  deps: PublishEdgeDeps = {},
): Promise<PublishEdgeResult> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const sleepImpl =
    deps.sleepImpl ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const readFileBytes =
    deps.readFileBytes ??
    ((filePath: string) => new Uint8Array(readFileSync(filePath)));
  const readTextFile =
    deps.readTextFile ?? ((filePath: string) => readFileSync(filePath, "utf8"));
  const secrets = [args.apiKey];

  const urls = buildEdgeEndpointUrls(args.productId);

  if (args.statusOnly) {
    const opId = args.operationId;
    if (!opId) {
      throw new Error("Missing required --operation-id when using --status");
    }
    const statusUrl =
      args.operationKind === "upload"
        ? urls.uploadOperationUrl(opId)
        : urls.publishOperationUrl(opId);
    const status = await fetchEdgeOperationStatus(
      statusUrl,
      args.clientId,
      args.apiKey,
      fetchImpl,
    );
    return {
      mode: "status",
      productId: args.productId,
      operationKind: args.operationKind,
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
    headers: buildEdgeAuthHeaders(args.clientId, args.apiKey, {
      "Content-Type": "application/zip",
    }),
    body: zipBytes,
  });
  const uploadRaw = await readResponseBody(uploadRes);
  if (!uploadRes.ok) {
    throw new Error(
      `Microsoft Edge Add-ons package upload failed (HTTP ${uploadRes.status}): ${redactEdgeSecrets(uploadRaw || uploadRes.statusText, secrets)}`,
    );
  }

  let uploadOperation: EdgeOperationResponse;
  const uploadLocation = uploadRes.headers.get("location");
  if (uploadRes.status === 202 || uploadLocation) {
    const uploadOpId = extractEdgeOperationId(uploadLocation);
    uploadOperation = await pollEdgeOperation(
      "Microsoft Edge Add-ons package upload",
      urls.uploadOperationUrl(uploadOpId),
      args,
      fetchImpl,
      sleepImpl,
    );
  } else {
    uploadOperation = uploadRaw
      ? parseJsonResponse<EdgeOperationResponse>(
          "Microsoft Edge Add-ons package upload",
          uploadRaw,
          secrets,
        )
      : { status: "Succeeded" };
    if (uploadOperation.status && uploadOperation.status !== "Succeeded") {
      throw new Error(
        formatOperationFailure(
          "Microsoft Edge Add-ons package upload",
          uploadOperation,
          secrets,
        ),
      );
    }
  }

  if (args.uploadOnly) {
    return {
      mode: "upload",
      productId: args.productId,
      uploadOperation,
    };
  }

  const notes = args.notesFile
    ? readTextFile(args.notesFile).trim()
    : (args.notes ?? "");

  const publishRes = await fetchImpl(urls.publishUrl, {
    method: "POST",
    headers: buildEdgeAuthHeaders(args.clientId, args.apiKey, {
      "Content-Type": "application/json",
    }),
    body: JSON.stringify(notes ? { notes } : {}),
  });
  const publishRaw = await readResponseBody(publishRes);
  if (!publishRes.ok) {
    const hint = publishRaw.includes("InProgressSubmission")
      ? " Another Edge Add-ons submission is already in review; wait for it to finish before submitting again."
      : "";
    throw new Error(
      `Microsoft Edge Add-ons publish failed (HTTP ${publishRes.status}): ${redactEdgeSecrets(publishRaw || publishRes.statusText, secrets)}${hint}`,
    );
  }

  let publishOperation: EdgeOperationResponse;
  const publishLocation = publishRes.headers.get("location");
  if (publishRes.status === 202 || publishLocation) {
    const publishOpId = extractEdgeOperationId(publishLocation);
    publishOperation = await pollEdgeOperation(
      "Microsoft Edge Add-ons publish submission",
      urls.publishOperationUrl(publishOpId),
      args,
      fetchImpl,
      sleepImpl,
    );
  } else {
    publishOperation = publishRaw
      ? parseJsonResponse<EdgeOperationResponse>(
          "Microsoft Edge Add-ons publish submission",
          publishRaw,
          secrets,
        )
      : { status: "Succeeded" };
    if (publishOperation.status && publishOperation.status !== "Succeeded") {
      throw new Error(
        formatOperationFailure(
          "Microsoft Edge Add-ons publish submission",
          publishOperation,
          secrets,
        ),
      );
    }
  }

  return {
    mode: "publish",
    productId: args.productId,
    uploadOperation,
    publishOperation,
  };
}

export async function main(
  argv: readonly string[] = Bun.argv.slice(2),
): Promise<void> {
  const parsed = parsePublishEdgeArgs(argv);
  const result = await publishEdgeAddons(parsed);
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
