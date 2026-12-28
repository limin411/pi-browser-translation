import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildExtension } from "../scripts/build-extension.ts";

const skipBrowserTest = process.env.PI_SKIP_BROWSER_TEST === "1";
const skipFirefoxTest = process.env.PI_SKIP_FIREFOX_TEST === "1";
const requireFirefoxTest = process.env.PI_REQUIRE_FIREFOX_TEST === "1";

const FIREFOX_ADDON_ID = "pi-browser-translation@limin411.github.io";
const TEST_EXT_UUID = "6b1f4c2a-9d3e-4a7b-8c5d-2e0f1a3b4c5d";

const rootPackage = JSON.parse(
  readFileSync(path.resolve(import.meta.dir, "..", "package.json"), "utf8"),
);
const expectedVersion = String(rootPackage.version ?? "");

function resolveFirefoxBinary(): string | null {
  const envBin = process.env.FIREFOX_BIN?.trim();
  if (envBin) return envBin;
  for (const name of ["firefox", "firefox-esr"]) {
    const found = Bun.which(name);
    if (found) return found;
  }
  const macPath = "/Applications/Firefox.app/Contents/MacOS/firefox";
  return existsSync(macPath) ? macPath : null;
}

function resolveGeckodriverBinary(): string | null {
  const envBin = process.env.GECKODRIVER_BIN?.trim();
  if (envBin) return envBin;
  return Bun.which("geckodriver") ?? null;
}

const firefoxBinary = resolveFirefoxBinary();
const geckodriverBinary = resolveGeckodriverBinary();
const shouldSkipFirefox =
  skipBrowserTest ||
  skipFirefoxTest ||
  (!requireFirefoxTest && (!firefoxBinary || !geckodriverBinary));

const ARTICLE_HTML = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <title>Firefox Local Translation Fixture</title>
    <style>
      body { margin: 0; padding: 24px; font-family: sans-serif; background: #ffffff; color: #0f172a; }
      h1 { font-size: 32px; line-height: 40px; }
      p { font-size: 16px; line-height: 24px; }
    </style>
  </head>
  <body>
    <h1 id="article-title">本地翻译功能测试标题</h1>
    <p id="article-para">这是第一段用于端到端验证的中文测试文本，长度足够触发内容脚本提取和翻译流程。</p>
    <p id="selection-para">请在这里选中划词弹窗测试这段文字来验证划词翻译弹窗和关闭行为。</p>
    <p id="english-para">This English paragraph stays unchanged when translating into English.</p>
  </body>
</html>
`;

interface FixtureSegment {
  readonly id: number;
  readonly t: string;
}

interface ChatRequestRecord {
  readonly model: string;
  readonly items: FixtureSegment[];
  readonly promptText: string;
}

const chatRequestLog: ChatRequestRecord[] = [];

const MOCK_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "*",
};

function extractPromptText(body: any): string {
  const messages = Array.isArray(body?.messages) ? body.messages : [];
  return messages
    .map((message: any) => {
      if (typeof message?.content === "string") return message.content;
      if (Array.isArray(message?.content)) {
        return message.content
          .map((part: any) => (typeof part?.text === "string" ? part.text : ""))
          .join("\n");
      }
      return "";
    })
    .join("\n");
}

function extractLastTagContent(
  text: string,
  openTag: string,
  closeTag: string,
): string | null {
  const end = text.lastIndexOf(closeTag);
  if (end === -1) return null;
  const start = text.lastIndexOf(openTag, end);
  if (start === -1 || start >= end) return null;
  return text.slice(start + openTag.length, end).trim();
}

function extractSegmentsFromPrompt(promptText: string): FixtureSegment[] {
  const raw = extractLastTagContent(
    promptText,
    "<segments_json>",
    "</segments_json>",
  );
  if (raw === null) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (row: any) =>
          row && typeof row.id === "number" && typeof row.t === "string",
      )
      .map((row: any) => ({ id: row.id, t: row.t }));
  } catch {
    return [];
  }
}

function translateFixtureText(text: string): string {
  if (text.includes("本地翻译功能测试标题")) {
    return "Local Translation Feature Test Title";
  }
  if (text.includes("第一段用于端到端验证")) {
    return "This is the first Chinese test paragraph used for end-to-end verification.";
  }
  if (text.includes("请在这里选中")) {
    return "Select and translate this text to verify the selection popover and dismissal flow.";
  }
  if (text.includes("划词弹窗测试")) {
    return "Selection Popover Test";
  }
  if (text.includes("This English paragraph stays unchanged")) {
    return text;
  }
  return `Translated: ${text}`;
}

async function handleChatCompletions(request: Request): Promise<Response> {
  const body = (await request.json()) as {
    model?: string;
    messages?: Array<{ role?: string; content?: unknown }>;
  };
  const promptText = extractPromptText(body);
  const segments = extractSegmentsFromPrompt(promptText);
  chatRequestLog.push({
    model: typeof body?.model === "string" ? body.model : "",
    items: segments,
    promptText,
  });

  let contentText: string;
  if (segments.length > 0) {
    contentText = `${segments
      .map((item) =>
        JSON.stringify({ id: item.id, t: translateFixtureText(item.t) }),
      )
      .join("\n")}\n`;
  } else {
    const selectionText =
      extractLastTagContent(
        promptText,
        "<selection_text>",
        "</selection_text>",
      ) ?? "";
    contentText = JSON.stringify({ t: translateFixtureText(selectionText) });
  }

  const model =
    typeof body?.model === "string" && body.model
      ? body.model
      : "mock-firefox-model";
  const sse = [
    `data: ${JSON.stringify({
      id: "chatcmpl-firefox",
      object: "chat.completion.chunk",
      created: 1,
      model,
      choices: [
        {
          index: 0,
          delta: { role: "assistant", content: contentText },
          finish_reason: null,
        },
      ],
    })}\n\n`,
    `data: ${JSON.stringify({
      id: "chatcmpl-firefox",
      object: "chat.completion.chunk",
      created: 1,
      model,
      choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
      usage: { prompt_tokens: 90, completion_tokens: 30, total_tokens: 120 },
    })}\n\n`,
    "data: [DONE]\n\n",
  ].join("");
  return new Response(sse, {
    status: 200,
    headers: {
      ...MOCK_CORS_HEADERS,
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache",
    },
  });
}

const MODIFIER_KEY_CODES: Record<string, string> = {
  alt: "\uE00A",
  option: "\uE00A",
  control: "\uE009",
  ctrl: "\uE009",
  shift: "\uE008",
  meta: "\uE03D",
  command: "\uE03D",
  cmd: "\uE03D",
};

const SPECIAL_KEY_CODES: Record<string, string> = {
  escape: "\uE00C",
  esc: "\uE00C",
  enter: "\uE007",
  return: "\uE006",
  tab: "\uE004",
  backspace: "\uE003",
  delete: "\uE017",
  space: "\uE00D",
  arrowup: "\uE013",
  arrowdown: "\uE015",
  arrowleft: "\uE012",
  arrowright: "\uE014",
};

function resolveKeyValue(key: string): string {
  if (!key) {
    throw new Error("WebDriver key value must be non-empty");
  }
  const named = SPECIAL_KEY_CODES[key.toLowerCase()];
  if (named) return named;
  if (key.length === 1) return key;
  throw new Error(`Unsupported WebDriver key: ${key}`);
}

class WebDriverClient {
  private readonly baseUrl: string;
  private sessionId = "";

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  getSessionId(): string {
    return this.sessionId;
  }

  private async request(
    method: string,
    route: string,
    body?: unknown,
    timeoutMs = 60000,
  ): Promise<any> {
    const init: RequestInit = {
      method,
      signal: AbortSignal.timeout(timeoutMs),
    };
    if (body !== undefined) {
      init.headers = { "Content-Type": "application/json; charset=utf-8" };
      init.body = JSON.stringify(body);
    }
    const response = await fetch(`${this.baseUrl}${route}`, init);
    const raw = await response.text();
    let parsed: any = null;
    if (raw) {
      try {
        parsed = JSON.parse(raw);
      } catch {
        // Keep raw response text for diagnostics.
      }
    }
    if (!response.ok) {
      const detail =
        parsed?.value?.message ||
        parsed?.value?.error ||
        raw ||
        `HTTP ${response.status}`;
      throw new Error(
        `WebDriver ${method} ${route} failed (HTTP ${response.status}): ${String(detail)}`,
      );
    }
    const value = parsed?.value;
    if (value && typeof value === "object" && typeof value.error === "string") {
      throw new Error(
        `WebDriver ${method} ${route} error ${value.error}: ${String(value.message ?? "")}`,
      );
    }
    return value;
  }

  async startSession(firefoxPath: string): Promise<void> {
    const response = await this.request("POST", "/session", {
      capabilities: {
        alwaysMatch: {
          browserName: "firefox",
          "moz:firefoxOptions": {
            binary: firefoxPath,
            args: ["-headless"],
            prefs: {
              "extensions.webextensions.uuids": JSON.stringify({
                [FIREFOX_ADDON_ID]: TEST_EXT_UUID,
              }),
              "xpinstall.signatures.required": false,
              "dom.disable_open_during_load": false,
            },
          },
        },
      },
    });
    const sessionId = response?.sessionId;
    if (typeof sessionId !== "string" || !sessionId) {
      throw new Error(
        `WebDriver session response missing sessionId: ${JSON.stringify(response)}`,
      );
    }
    this.sessionId = sessionId;
  }

  async installAddon(addonPath: string): Promise<string> {
    return this.request(
      "POST",
      `/session/${this.sessionId}/moz/addon/install`,
      { path: addonPath, temporary: true },
    );
  }

  async deleteSession(): Promise<void> {
    if (!this.sessionId) return;
    const sessionId = this.sessionId;
    this.sessionId = "";
    await this.request("DELETE", `/session/${sessionId}`, undefined, 5000);
  }

  async navigate(url: string): Promise<void> {
    await this.request("POST", `/session/${this.sessionId}/url`, { url });
    await this.waitUntil(
      () => this.executeScript("return document.readyState === 'complete';"),
      10000,
      `document ready after navigating to ${url}`,
    );
  }

  async executeScript(
    script: string,
    args: readonly unknown[] = [],
  ): Promise<any> {
    return this.request("POST", `/session/${this.sessionId}/execute/sync`, {
      script,
      args: Array.from(args),
    });
  }

  async executeAsyncScript(
    script: string,
    args: readonly unknown[] = [],
  ): Promise<any> {
    return this.request("POST", `/session/${this.sessionId}/execute/async`, {
      script,
      args: Array.from(args),
    });
  }

  async sendKeyCombo(
    modifiers: string | readonly string[],
    key: string,
  ): Promise<void> {
    const modifierList =
      typeof modifiers === "string"
        ? modifiers
            .split("+")
            .map((part) => part.trim())
            .filter((part) => part.length > 0)
        : Array.from(modifiers);
    const modifierCodes = modifierList.map((modifier) => {
      const code = MODIFIER_KEY_CODES[modifier.toLowerCase()];
      if (!code) {
        throw new Error(`Unsupported WebDriver modifier key: ${modifier}`);
      }
      return code;
    });
    const keyValue = resolveKeyValue(key);
    const actions: Array<{ type: "keyDown" | "keyUp"; value: string }> = [];
    for (const code of modifierCodes) {
      actions.push({ type: "keyDown", value: code });
    }
    actions.push({ type: "keyDown", value: keyValue });
    actions.push({ type: "keyUp", value: keyValue });
    for (const code of modifierCodes.slice().reverse()) {
      actions.push({ type: "keyUp", value: code });
    }
    await this.request("POST", `/session/${this.sessionId}/actions`, {
      actions: [{ type: "key", id: "keyboard", actions }],
    });
  }

  async waitUntil(
    predicateFn: () => Promise<unknown> | unknown,
    timeoutMs = 10000,
    label = "condition",
  ): Promise<any> {
    const deadline = Date.now() + timeoutMs;
    let lastError: unknown = null;
    while (Date.now() < deadline) {
      try {
        const value = await predicateFn();
        lastError = null;
        if (value) return value;
      } catch (err) {
        lastError = err;
      }
      await Bun.sleep(100);
    }
    const detail =
      lastError instanceof Error
        ? `: ${lastError.message}`
        : lastError
          ? `: ${String(lastError)}`
          : "";
    throw new Error(
      `Timed out after ${timeoutMs}ms waiting for ${label}${detail}`,
    );
  }
}

class LogSink {
  private chars: string[] = [];
  private length = 0;

  push(chunk: string): void {
    this.chars.push(chunk);
    this.length += chunk.length;
    while (this.length > 16000 && this.chars.length > 0) {
      const first = this.chars[0];
      if (first.length <= this.length - 16000) {
        this.chars.shift();
        this.length -= first.length;
      } else {
        this.chars[0] = first.slice(this.length - 16000);
        this.length = 16000;
      }
    }
  }

  text(): string {
    return this.chars.join("");
  }
}

function attachLogCollector(
  stream: ReadableStream<Uint8Array> | null | undefined,
  sink: LogSink,
): void {
  if (!stream) return;
  void (async () => {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) sink.push(decoder.decode(value, { stream: true }));
      }
    } catch {
      // Ignore stream teardown errors.
    }
  })();
}

async function allocateFreeLocalhostPort(): Promise<number> {
  const probe = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: () => new Response(""),
  });
  const port = probe.port;
  await probe.stop(true);
  if (typeof port !== "number" || port <= 0) {
    throw new Error("Failed to allocate a free localhost port");
  }
  return port;
}

async function waitForGeckodriverReady(
  driverBaseUrl: string,
  proc: ReturnType<typeof Bun.spawn>,
  getLogs: () => string,
  timeoutMs = 20000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(
        `geckodriver exited before becoming ready (exit ${proc.exitCode})\n${getLogs()}`,
      );
    }
    try {
      const response = await fetch(`${driverBaseUrl}/status`, {
        signal: AbortSignal.timeout(2000),
      });
      if (response.ok) {
        const payload = (await response.json()) as {
          value?: { ready?: boolean };
        };
        if (payload?.value?.ready === true) return;
      }
    } catch {
      // geckodriver may not be listening yet.
    }
    await Bun.sleep(100);
  }
  throw new Error(
    `Timed out waiting for geckodriver at ${driverBaseUrl}\n${getLogs()}`,
  );
}

function waitForOptionsMount(client: WebDriverClient): Promise<any> {
  return client.waitUntil(
    () =>
      client.executeScript(
        `const root = document.querySelector("[data-pi-options-root]");
         const badge = document.getElementById("ext-version-badge");
         const navItems = document.querySelectorAll("[data-nav-target]");
         return Boolean(
           root &&
           badge &&
           badge.textContent.trim() === arguments[0] &&
           navItems.length === 6
         );`,
        [`v${expectedVersion}`],
      ),
    15000,
    "options page mount and version badge",
  );
}

async function clickSelector(
  client: WebDriverClient,
  selector: string,
): Promise<void> {
  const clicked = await client.executeScript(
    `const el = document.querySelector(arguments[0]);
     if (!el) throw new Error("Missing element: " + arguments[0]);
     el.click();
     return true;`,
    [selector],
  );
  if (!clicked) {
    throw new Error(`Failed to click ${selector}`);
  }
}

async function setInputValue(
  client: WebDriverClient,
  selector: string,
  value: string,
): Promise<void> {
  await client.executeScript(
    `const el = document.querySelector(arguments[0]);
     if (!el) throw new Error("Missing input: " + arguments[0]);
     el.value = arguments[1];
     el.dispatchEvent(new Event("input", { bubbles: true }));
     return true;`,
    [selector, value],
  );
}

async function getExtensionStorage(
  client: WebDriverClient,
  defaults: Record<string, unknown>,
): Promise<Record<string, any>> {
  const result = await client.executeAsyncScript(
    `const done = arguments[arguments.length - 1];
     browser.storage.local.get(arguments[0]).then(
       (value) => done({ ok: true, value }),
       (error) => done({ ok: false, error: String(error) })
     );`,
    [defaults],
  );
  if (!result?.ok) {
    throw new Error(
      `browser.storage.local.get failed: ${String(result?.error)}`,
    );
  }
  return result.value ?? {};
}

async function permissionsContains(
  client: WebDriverClient,
  origins: readonly string[],
): Promise<boolean> {
  const result = await client.executeAsyncScript(
    `const done = arguments[arguments.length - 1];
     browser.permissions.contains({ origins: arguments[0] }).then(
       (granted) => done({ ok: true, granted: Boolean(granted) }),
       (error) => done({ ok: false, error: String(error) })
     );`,
    [Array.from(origins)],
  );
  if (!result?.ok) {
    throw new Error(
      `browser.permissions.contains failed: ${String(result?.error)}`,
    );
  }
  return Boolean(result.granted);
}

const firefoxDescribe = shouldSkipFirefox ? describe.skip : describe;

firefoxDescribe(
  "Headless Firefox native W3C WebDriver real-engine verification",
  () => {
    let tempRoot = "";
    let buildDir = "";
    let mockServer: ReturnType<typeof Bun.serve> | null = null;
    let geckodriverProc: ReturnType<typeof Bun.spawn> | null = null;
    let client: WebDriverClient | null = null;
    let baseUrl = "";
    let optionsUrl = "";

    beforeAll(async () => {
      if (!firefoxBinary || !existsSync(firefoxBinary)) {
        throw new Error(
          `Firefox binary not found (${String(firefoxBinary)}). Install Firefox, set FIREFOX_BIN, or run without PI_REQUIRE_FIREFOX_TEST=1 to skip Firefox E2E tests.`,
        );
      }
      if (!geckodriverBinary || !existsSync(geckodriverBinary)) {
        throw new Error(
          `geckodriver binary not found (${String(geckodriverBinary)}). Install geckodriver, set GECKODRIVER_BIN, or run without PI_REQUIRE_FIREFOX_TEST=1 to skip Firefox E2E tests.`,
        );
      }

      tempRoot = mkdtempSync(path.join(tmpdir(), "pi-firefox-e2e-"));
      buildDir = path.join(tempRoot, "firefox");
      chatRequestLog.length = 0;
      await buildExtension({
        target: "firefox",
        outDir: buildDir,
        zip: false,
      });

      mockServer = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        async fetch(request) {
          const url = new URL(request.url);
          if (request.method === "OPTIONS") {
            return new Response(null, {
              status: 204,
              headers: MOCK_CORS_HEADERS,
            });
          }
          if (url.pathname === "/article.html") {
            return new Response(ARTICLE_HTML, {
              headers: { "Content-Type": "text/html; charset=utf-8" },
            });
          }
          if (
            url.pathname === "/v1/chat/completions" &&
            request.method === "POST"
          ) {
            return handleChatCompletions(request);
          }
          return new Response("Not Found", { status: 404 });
        },
      });
      baseUrl = `http://127.0.0.1:${mockServer.port}`;
      optionsUrl = `moz-extension://${TEST_EXT_UUID}/options.html`;

      const driverPort = await allocateFreeLocalhostPort();
      const driverBaseUrl = `http://127.0.0.1:${driverPort}`;
      const geckodriverLog = new LogSink();
      geckodriverProc = Bun.spawn(
        [
          geckodriverBinary,
          "--host",
          "127.0.0.1",
          "--port",
          String(driverPort),
        ],
        {
          cwd: tempRoot,
          env: {
            ...process.env,
            MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1",
          },
          stdin: "ignore",
          stdout: "pipe",
          stderr: "pipe",
        },
      );
      attachLogCollector(geckodriverProc.stdout, geckodriverLog);
      attachLogCollector(geckodriverProc.stderr, geckodriverLog);

      await waitForGeckodriverReady(
        driverBaseUrl,
        geckodriverProc,
        () => geckodriverLog.text() || "(no geckodriver output)",
      );

      client = new WebDriverClient(driverBaseUrl);
      await client.startSession(firefoxBinary);
      const installedAddonId = await client.installAddon(buildDir);
      expect(installedAddonId).toBe(FIREFOX_ADDON_ID);
    }, 60000);

    afterAll(async () => {
      if (client) {
        try {
          if (client.getSessionId()) {
            await Promise.race([
              client.deleteSession(),
              Bun.sleep(5000).then(() => undefined),
            ]);
          }
        } catch {
          // Ignore WebDriver session teardown failures.
        }
        client = null;
      }
      if (geckodriverProc) {
        try {
          geckodriverProc.kill();
        } catch {
          // Ignore kill failures for an already exited process.
        }
        let exited = false;
        try {
          exited = await Promise.race([
            geckodriverProc.exited.then(() => true),
            Bun.sleep(3000).then(() => false),
          ]);
        } catch {
          exited = true;
        }
        if (!exited) {
          try {
            geckodriverProc.kill("SIGKILL");
          } catch {
            // Ignore kill failures.
          }
          try {
            await geckodriverProc.exited;
          } catch {
            // Ignore wait failures.
          }
        }
        geckodriverProc = null;
      }
      if (mockServer) {
        try {
          await mockServer.stop(true);
        } catch {
          try {
            mockServer.stop();
          } catch {
            // Ignore server stop failures.
          }
        }
        mockServer = null;
      }
      if (tempRoot) {
        try {
          rmSync(tempRoot, { recursive: true, force: true });
        } catch {
          // Ignore cleanup failures.
        }
        tempRoot = "";
      }
      chatRequestLog.length = 0;
    }, 20000);

    test("extension loads options UI, lazy English locale chunk, and persists config in browser.storage.local", async () => {
      if (!client) throw new Error("WebDriver client not initialized");
      await client.navigate(optionsUrl);
      await waitForOptionsMount(client);

      const initial = await client.executeScript(
        `const root = document.querySelector("[data-pi-options-root]");
         const navLabels = Array.from(document.querySelectorAll("[data-nav-target]")).map((el) => el.textContent.trim());
         window.__piFirefoxErrorLog = "";
         window.addEventListener("error", (event) => {
           window.__piFirefoxErrorLog += String(event.message || event.error || "error") + "\\n";
         });
         window.addEventListener("unhandledrejection", (event) => {
           window.__piFirefoxErrorLog += String(event.reason || "rejection") + "\\n";
         });
         return {
           hasRoot: Boolean(root),
           lang: document.documentElement.lang,
           title: document.title,
           navCount: navLabels.length,
           badge: document.getElementById("ext-version-badge")?.textContent?.trim() || "",
           hostBannerHidden: Boolean(document.getElementById("host-permissions-banner")?.hidden),
         };`,
      );
      expect(initial.hasRoot).toBe(true);
      expect(initial.lang).toBe("zh-CN");
      expect(initial.title).toBe("Pi Browser Translation — 设置");
      expect(initial.navCount).toBe(6);
      expect(initial.badge).toBe(`v${expectedVersion}`);
      expect(initial.hostBannerHidden).toBe(true);

      await clickSelector(client, '[data-nav-target="ai"]');
      await clickSelector(client, "#provider-picker-trigger");
      await client.waitUntil(
        () =>
          client.executeScript(
            `return Boolean(document.getElementById("provider-picker-search"));`,
          ),
        5000,
        "provider picker search input",
      );
      await setInputValue(client, "#provider-picker-search", "custom-openai");
      await client.waitUntil(
        () =>
          client.executeScript(
            `return Boolean(document.querySelector('#provider-picker [data-option-value="custom-openai"]'));`,
          ),
        5000,
        "custom-openai provider option",
      );
      await clickSelector(
        client,
        '#provider-picker [data-option-value="custom-openai"]',
      );
      await client.waitUntil(
        () =>
          client.executeScript(
            `const modelInput = document.getElementById("custom-model-input");
             const basePanel = document.getElementById("baseurl-panel");
             return Boolean(modelInput && !modelInput.hidden && basePanel && !basePanel.hidden);`,
          ),
        5000,
        "custom provider base URL and model fields",
      );
      await setInputValue(client, "#baseurl-input", `${baseUrl}/v1`);
      await setInputValue(client, "#custom-model-input", "mock-firefox-model");
      await clickSelector(client, "#save-config-btn");
      await client.waitUntil(
        async () => {
          const stored = await getExtensionStorage(client, {
            provider: "",
            model: "",
            baseUrl: "",
          });
          return (
            stored.provider === "custom-openai" &&
            stored.model === "mock-firefox-model" &&
            stored.baseUrl === `${baseUrl}/v1`
          );
        },
        10000,
        "AI config persisted to browser.storage.local",
      );
      await client.waitUntil(
        () =>
          client.executeScript(
            `return Boolean(document.getElementById("config-dirty-badge")?.hidden);`,
          ),
        5000,
        "config dirty badge cleared after save",
      );

      await clickSelector(client, '[data-nav-target="preferences"]');
      await client.waitUntil(
        () =>
          client.executeScript(
            `const section = document.getElementById("preferences-section");
             return Boolean(section && !section.hidden);`,
          ),
        5000,
        "preferences section visible",
      );
      await clickSelector(client, "#target-lang-picker-trigger");
      await client.waitUntil(
        () =>
          client.executeScript(
            `return Boolean(document.querySelector('#target-lang-picker [data-option-value="English"]'));`,
          ),
        5000,
        "English target language option",
      );
      await clickSelector(
        client,
        '#target-lang-picker [data-option-value="English"]',
      );
      await clickSelector(client, "#save-prefs-btn");
      await client.waitUntil(
        async () => {
          const state = await client.executeScript(
            `return {
               lang: document.documentElement.lang,
               title: document.title,
               navLabels: Array.from(document.querySelectorAll("[data-nav-target]")).map((el) => el.textContent.trim()),
             };`,
          );
          return (
            state.lang === "en" &&
            state.title === "Pi Browser Translation — Settings" &&
            Array.isArray(state.navLabels) &&
            state.navLabels.join("|") ===
              "Model|Preferences|Read Aloud|Shortcuts|Usage|Guide & Privacy"
          );
        },
        10000,
        "lazy en locale chunk loaded and English UI applied",
      );

      const storedBeforeReload = await getExtensionStorage(client, {
        provider: "",
        model: "",
        apiKey: "",
        baseUrl: "",
        targetLang: "",
      });
      expect(storedBeforeReload.provider).toBe("custom-openai");
      expect(storedBeforeReload.model).toBe("mock-firefox-model");
      expect(storedBeforeReload.baseUrl).toBe(`${baseUrl}/v1`);
      expect(storedBeforeReload.targetLang).toBe("English");

      const errorsBeforeReload = await client.executeScript(
        `return typeof window.__piFirefoxErrorLog === "string" ? window.__piFirefoxErrorLog : "missing error collector";`,
      );
      expect(errorsBeforeReload).toBe("");

      await client.navigate(optionsUrl);
      await waitForOptionsMount(client);
      await client.waitUntil(
        async () => {
          const state = await client.executeScript(
            `return {
               lang: document.documentElement.lang,
               title: document.title,
               navLabels: Array.from(document.querySelectorAll("[data-nav-target]")).map((el) => el.textContent.trim()),
               status: document.getElementById("ai-status-text")?.textContent?.trim() || "",
             };`,
          );
          return (
            state.lang === "en" &&
            state.title === "Pi Browser Translation — Settings" &&
            Array.isArray(state.navLabels) &&
            state.navLabels.join("|") ===
              "Model|Preferences|Read Aloud|Shortcuts|Usage|Guide & Privacy" &&
            state.status.includes("custom-openai/mock-firefox-model")
          );
        },
        15000,
        "reloaded options page restores English locale and persisted config",
      );
      const storedAfterReload = await getExtensionStorage(client, {
        provider: "",
        model: "",
        apiKey: "",
        baseUrl: "",
        targetLang: "",
      });
      expect(storedAfterReload.provider).toBe("custom-openai");
      expect(storedAfterReload.model).toBe("mock-firefox-model");
      expect(storedAfterReload.baseUrl).toBe(`${baseUrl}/v1`);
      expect(storedAfterReload.targetLang).toBe("English");

      await client.executeScript(
        `window.__piFirefoxErrorLog = "";
         window.addEventListener("error", (event) => {
           window.__piFirefoxErrorLog += String(event.message || event.error || "error") + "\\n";
         });
         window.addEventListener("unhandledrejection", (event) => {
           window.__piFirefoxErrorLog += String(event.reason || "rejection") + "\\n";
         });
         return true;`,
      );
      await clickSelector(client, "#provider-picker-trigger");
      await clickSelector(client, "#provider-picker-trigger");
      const errorsAfterReload = await client.executeScript(
        `return typeof window.__piFirefoxErrorLog === "string" ? window.__piFirefoxErrorLog : "missing error collector";`,
      );
      expect(errorsAfterReload).toBe("");
    }, 45000);

    test("content.js injects, streams runtime.connect translation via the background event page, and restores in 0ms without new upstream calls", async () => {
      if (!client) throw new Error("WebDriver client not initialized");
      chatRequestLog.length = 0;
      await client.navigate(`${baseUrl}/article.html`);
      await client.waitUntil(
        () =>
          client.executeScript(
            `return document.readyState === "complete" && Boolean(document.getElementById("article-title"));`,
          ),
        10000,
        "article page loaded",
      );
      await Bun.sleep(500);

      const before = await client.executeScript(
        `const title = document.getElementById("article-title");
         const para = document.getElementById("article-para");
         title.setAttribute("data-fixture-orig", "1");
         para.setAttribute("data-fixture-orig", "1");
         return {
           titleNodeType: title.firstChild?.nodeType,
           titleNodeValue: title.firstChild?.nodeValue || "",
           titleChildCount: title.childNodes.length,
           paraNodeType: para.firstChild?.nodeType,
           paraChildCount: para.childNodes.length,
           hasTransNodes: document.querySelectorAll(".pi-trans-node").length,
         };`,
      );
      expect(before.titleNodeType).toBe(3);
      expect(before.titleNodeValue).toContain("本地翻译功能测试标题");
      expect(before.titleChildCount).toBe(1);
      expect(before.paraNodeType).toBe(3);
      expect(before.paraChildCount).toBe(1);
      expect(before.hasTransNodes).toBe(0);

      await client.sendKeyCombo(["Alt"], "p");
      await client.waitUntil(
        () =>
          client.executeScript(
            `const title = document.querySelector("#article-title .pi-trans-node");
             const para = document.querySelector("#article-para .pi-trans-node");
             return Boolean(
               title &&
               title.textContent === "Local Translation Feature Test Title" &&
               para &&
               para.textContent.includes("first Chinese test paragraph")
             );`,
          ),
        15000,
        "translated .pi-trans-node elements rendered via streaming port",
      );

      expect(chatRequestLog.length).toBeGreaterThanOrEqual(1);
      expect(chatRequestLog[0].model).toBe("mock-firefox-model");
      const requestedTexts = chatRequestLog.flatMap((entry) =>
        entry.items.map((item) => item.t),
      );
      expect(
        requestedTexts.some((text) => text.includes("本地翻译功能测试标题")),
      ).toBe(true);

      const active = await client.executeScript(
        `const title = document.getElementById("article-title");
         const para = document.getElementById("article-para");
         const titleTrans = title.querySelector(".pi-trans-node");
         const paraTrans = para.querySelector(".pi-trans-node");
         const english = document.getElementById("english-para");
         return {
           titleMarkerPreserved: title.getAttribute("data-fixture-orig") === "1",
           paraMarkerPreserved: para.getAttribute("data-fixture-orig") === "1",
           titleOriginalSlotPreserved: title.firstChild?.nodeType === 3 && title.childNodes.length === 2,
           paraOriginalSlotPreserved: para.firstChild?.nodeType === 3 && para.childNodes.length === 2,
           titleTransText: titleTrans?.textContent || "",
           titleTransDisplay: titleTrans ? getComputedStyle(titleTrans).display : "",
           paraTransText: paraTrans?.textContent || "",
           englishHasTrans: Boolean(english.querySelector(".pi-trans-node")),
           titleState: title.getAttribute("data-pi-trans-state") || "",
         };`,
      );
      expect(active.titleMarkerPreserved).toBe(true);
      expect(active.paraMarkerPreserved).toBe(true);
      expect(active.titleOriginalSlotPreserved).toBe(true);
      expect(active.paraOriginalSlotPreserved).toBe(true);
      expect(active.titleTransText).toBe(
        "Local Translation Feature Test Title",
      );
      expect(active.titleTransDisplay).not.toBe("none");
      expect(active.paraTransText).toContain("first Chinese test paragraph");
      expect(active.englishHasTrans).toBe(false);
      expect(active.titleState).toBe("done");

      const requestCountBeforeRestore = chatRequestLog.length;
      await client.sendKeyCombo(["Alt"], "p");
      await client.waitUntil(
        () =>
          client.executeScript(
            `const titleTrans = document.querySelector("#article-title .pi-trans-node");
             return Boolean(
               document.documentElement.classList.contains("pi-trans-hidden") &&
               titleTrans &&
               getComputedStyle(titleTrans).display === "none"
             );`,
          ),
        5000,
        "0ms restore hides translated nodes",
      );
      await Bun.sleep(300);
      expect(chatRequestLog.length).toBe(requestCountBeforeRestore);

      const restored = await client.executeScript(
        `const title = document.getElementById("article-title");
         const para = document.getElementById("article-para");
         const titleTrans = title.querySelector(".pi-trans-node");
         return {
           titleMarkerPreserved: title.getAttribute("data-fixture-orig") === "1",
           paraMarkerPreserved: para.getAttribute("data-fixture-orig") === "1",
           titleFirstChildNodeType: title.firstChild?.nodeType,
           titleNodeValue: title.firstChild?.nodeValue || "",
           titleText: title.textContent || "",
           paraFirstChildNodeValue: para.firstChild?.nodeValue || "",
           paraText: para.textContent || "",
           titleTransDisplay: titleTrans ? getComputedStyle(titleTrans).display : "",
           titleDisplay: getComputedStyle(title).display,
         };`,
      );
      expect(restored.titleMarkerPreserved).toBe(true);
      expect(restored.paraMarkerPreserved).toBe(true);
      expect(restored.titleFirstChildNodeType).toBe(3);
      expect(restored.titleNodeValue).toContain("本地翻译功能测试标题");
      expect(restored.titleText).toContain("本地翻译功能测试标题");
      expect(restored.paraFirstChildNodeValue).toContain(
        "这是第一段用于端到端验证",
      );
      expect(restored.paraText).toContain("这是第一段用于端到端验证");
      expect(restored.titleTransDisplay).toBe("none");
      expect(restored.titleDisplay).not.toBe("none");
    }, 45000);

    test("selection popover translates selected text via Alt+t and closes cleanly on Escape", async () => {
      if (!client) throw new Error("WebDriver client not initialized");
      await client.navigate(`${baseUrl}/article.html`);
      await client.waitUntil(
        () =>
          client.executeScript(
            `return document.readyState === "complete" && Boolean(document.getElementById("selection-para"));`,
          ),
        10000,
        "article page loaded for selection",
      );
      await Bun.sleep(500);

      const selectedText = await client.executeScript(
        `const p = document.getElementById("selection-para");
         const textNode = p.firstChild;
         const source = textNode.nodeValue || "";
         const target = "划词弹窗测试";
         const start = source.indexOf(target);
         if (start < 0) throw new Error("Selection fixture text not found");
         const range = document.createRange();
         range.setStart(textNode, start);
         range.setEnd(textNode, start + target.length);
         const selection = window.getSelection();
         selection.removeAllRanges();
         selection.addRange(range);
         return selection.toString();`,
      );
      expect(selectedText).toBe("划词弹窗测试");

      await client.sendKeyCombo(["Alt"], "t");
      await client.waitUntil(
        () =>
          client.executeScript(
            `const pop = document.querySelector(".pi-trans-selection-popover");
             const body = pop?.querySelector(".pi-sel-body");
             return Boolean(pop && body && body.textContent.trim() === "Selection Popover Test");`,
          ),
        15000,
        "selection translation popover rendered",
      );

      const popoverState = await client.executeScript(
        `const pop = document.querySelector(".pi-trans-selection-popover");
         return {
           bodyText: pop?.querySelector(".pi-sel-body")?.textContent?.trim() || "",
           display: pop ? getComputedStyle(pop).display : "",
           imgCount: pop ? pop.querySelectorAll("img").length : -1,
         };`,
      );
      expect(popoverState.bodyText).toBe("Selection Popover Test");
      expect(popoverState.display).not.toBe("none");
      expect(popoverState.imgCount).toBe(0);

      await client.sendKeyCombo([], "Escape");
      await client.waitUntil(
        () =>
          client.executeScript(
            `return document.querySelector(".pi-trans-selection-popover") === null;`,
          ),
        5000,
        "selection popover dismissed on Escape",
      );
    }, 45000);

    test("tabbed options page allows usage stats, cache stats, clear usage, and test connection IPC", async () => {
      if (!client) throw new Error("WebDriver client not initialized");
      await client.navigate(optionsUrl);
      await waitForOptionsMount(client);

      await clickSelector(client, '[data-nav-target="usage"]');
      await client.waitUntil(
        () =>
          client.executeScript(
            `const requests = Number.parseInt(document.getElementById("usage-requests-count")?.textContent?.trim() || "0", 10);
             const tokens = Number.parseInt(document.getElementById("usage-total-tokens")?.textContent?.trim() || "0", 10);
             return requests >= 1 && tokens >= 120;`,
          ),
        10000,
        "usage stats loaded in tabbed options page",
      );
      const usageStatusText = await client.executeScript(
        `return (document.getElementById("usage-status")?.textContent || "").trim();`,
      );
      expect(usageStatusText).toBe("");

      await clickSelector(client, "#clear-usage-btn");
      await client.waitUntil(
        () =>
          client.executeScript(
            `const total = (document.getElementById("usage-total-tokens")?.textContent || "").trim();
             const requests = (document.getElementById("usage-requests-count")?.textContent || "").trim();
             const status = document.getElementById("usage-status");
             return total === "0" && requests === "0" && status?.getAttribute("data-tone") === "ok";`,
          ),
        10000,
        "usage stats cleared with ok status",
      );

      await clickSelector(client, '[data-nav-target="preferences"]');
      await client.waitUntil(
        () =>
          client.executeScript(
            `const meta = (document.getElementById("cache-stats-meta")?.textContent || "").trim();
             const status = (document.getElementById("cache-status")?.textContent || "").trim();
             return meta.length > 0 && status === "";`,
          ),
        10000,
        "cache stats loaded in tabbed options page",
      );

      await clickSelector(client, '[data-nav-target="ai"]');
      await clickSelector(client, "#test-connection-btn");
      await client.waitUntil(
        () =>
          client.executeScript(
            `const result = document.getElementById("test-result");
             return Boolean(result && result.getAttribute("data-tone") === "ok" && (result.textContent || "").trim().length > 0);`,
          ),
        15000,
        "test connection succeeded in tabbed options page",
      );
    }, 45000);

    test("options page host_permissions banner reacts to Firefox permissions.onRemoved", async () => {
      if (!client) throw new Error("WebDriver client not initialized");
      await client.navigate(optionsUrl);
      await waitForOptionsMount(client);

      await client.waitUntil(
        () => permissionsContains(client, ["https://*/*"]),
        10000,
        "temporary add-on holds host permission",
      );
      await client.waitUntil(
        () =>
          client.executeScript(
            `const banner = document.getElementById("host-permissions-banner");
             return Boolean(banner && banner.hidden === true);`,
          ),
        5000,
        "host permissions banner initially hidden",
      );

      const removalResult = await client.executeAsyncScript(
        `const done = arguments[arguments.length - 1];
         browser.permissions.remove({ origins: ["https://*/*"] }).then(
           (removed) => done({ ok: true, removed: Boolean(removed) }),
           (error) => done({ ok: false, error: String(error) })
         );`,
      );
      expect(removalResult?.ok).toBe(true);
      await client.waitUntil(
        async () => !(await permissionsContains(client, ["https://*/*"])),
        5000,
        "host permission removed from temporary add-on",
      );

      await client.waitUntil(
        () =>
          client.executeScript(
            `const banner = document.getElementById("host-permissions-banner");
             const title = document.getElementById("host-permissions-title");
             const desc = document.getElementById("host-permissions-desc");
             const btn = document.getElementById("host-permissions-grant-btn");
             return Boolean(
               banner &&
               banner.hidden === false &&
               title &&
               title.textContent.trim().length > 0 &&
               desc &&
               desc.textContent.trim().length > 0 &&
               btn &&
               btn.disabled === false
             );`,
          ),
        10000,
        "host permissions banner visible after permission removal",
      );

      const bannerState = await client.executeScript(
        `return {
           title: document.getElementById("host-permissions-title")?.textContent?.trim() || "",
           desc: document.getElementById("host-permissions-desc")?.textContent?.trim() || "",
           btnText: document.getElementById("host-permissions-grant-btn")?.textContent?.trim() || "",
           btnDisabled: Boolean(document.getElementById("host-permissions-grant-btn")?.disabled),
           btnHasDisabledAttr: Boolean(document.getElementById("host-permissions-grant-btn")?.hasAttribute("disabled")),
         };`,
      );
      expect(bannerState.title).toBe("Website Access Permission Required");
      expect(bannerState.desc).toContain("website");
      expect(bannerState.btnText).toBe("Grant Website Access");
      expect(bannerState.btnDisabled).toBe(false);
      expect(bannerState.btnHasDisabledAttr).toBe(false);
    }, 30000);
  },
);
