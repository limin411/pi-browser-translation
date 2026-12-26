import { describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildExtension } from "../scripts/build-extension.ts";

const skipBrowserTest = process.env.PI_SKIP_BROWSER_TEST === "1";
const chromeBinary =
  process.env.CHROME_BIN ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

interface CdpMessage {
  id?: number;
  method?: string;
  params?: Record<string, any>;
  result?: any;
  error?: { code: number; message: string };
}

class CdpClient {
  private readonly ws: WebSocket;
  private nextId = 0;
  private readonly pending = new Map<
    number,
    {
      resolve: (value: any) => void;
      reject: (error: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  private readonly listeners = new Map<string, Set<(params: any) => void>>();

  constructor(ws: WebSocket) {
    this.ws = ws;
    this.ws.addEventListener("message", (event) => {
      this.handleMessage(event);
    });
  }

  private handleMessage(event: MessageEvent) {
    let raw: any = event.data;
    if (typeof raw !== "string") {
      if (raw instanceof ArrayBuffer) {
        raw = new TextDecoder().decode(raw);
      } else if (ArrayBuffer.isView(raw)) {
        raw = new TextDecoder().decode(raw as ArrayBufferView);
      } else {
        raw = String(raw);
      }
    }
    let message: CdpMessage;
    try {
      message = JSON.parse(raw);
    } catch {
      return;
    }

    if (typeof message.id === "number") {
      const entry = this.pending.get(message.id);
      if (!entry) return;
      this.pending.delete(message.id);
      clearTimeout(entry.timer);
      if (message.error) {
        entry.reject(
          new Error(
            `CDP error ${message.error.code}: ${message.error.message}`,
          ),
        );
      } else {
        entry.resolve(message.result ?? {});
      }
      return;
    }

    if (typeof message.method === "string") {
      const handlers = this.listeners.get(message.method);
      if (!handlers) return;
      for (const handler of Array.from(handlers)) {
        try {
          handler(message.params ?? {});
        } catch {
          // Ignore listener failures.
        }
      }
    }
  }

  send(method: string, params: Record<string, unknown> = {}): Promise<any> {
    return new Promise((resolve, reject) => {
      const id = ++this.nextId;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP command timed out: ${method}`));
      }, 15000);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (err) {
        this.pending.delete(id);
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  on(method: string, handler: (params: any) => void): () => void {
    let handlers = this.listeners.get(method);
    if (!handlers) {
      handlers = new Set();
      this.listeners.set(method, handlers);
    }
    handlers.add(handler);
    return () => {
      handlers?.delete(handler);
    };
  }

  waitForEvent(
    method: string,
    timeoutMs: number,
    label?: string,
  ): Promise<any> {
    return new Promise((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      const off = this.on(method, (params) => {
        if (timer !== null) clearTimeout(timer);
        off();
        resolve(params);
      });
      timer = setTimeout(() => {
        off();
        reject(
          new Error(`Timed out waiting for event ${label ?? method}`),
        );
      }, timeoutMs);
    });
  }

  async navigate(url: string): Promise<void> {
    const loaded = this.waitForEvent(
      "Page.loadEventFired",
      15000,
      `load ${url}`,
    );
    const result = await this.send("Page.navigate", { url });
    if (result && typeof result.errorText === "string" && result.errorText) {
      throw new Error(`Failed to navigate to ${url}: ${result.errorText}`);
    }
    await loaded;
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // Ignore close failures.
    }
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error("CDP connection closed"));
    }
    this.pending.clear();
  }
}

async function openCdpClient(wsUrl: string): Promise<CdpClient> {
  const ws = new WebSocket(wsUrl);
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      try {
        ws.close();
      } catch {
        // Ignore close failures.
      }
      reject(new Error(`Timed out connecting to Chrome CDP endpoint ${wsUrl}`));
    }, 10000);
    ws.addEventListener(
      "open",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
    ws.addEventListener(
      "error",
      () => {
        clearTimeout(timer);
        reject(new Error(`Failed to connect to Chrome CDP endpoint ${wsUrl}`));
      },
      { once: true },
    );
  });
  return new CdpClient(ws);
}

async function waitForDevToolsEndpoint(
  proc: ReturnType<typeof Bun.spawn>,
  timeoutMs = 20000,
): Promise<{ browserWsUrl: string; debugPort: number }> {
  const stderr = proc.stderr;
  if (!stderr || typeof stderr === "string") {
    throw new Error("Chrome stderr pipe is unavailable");
  }
  const reader = stderr.getReader();
  const decoder = new TextDecoder();
  let output = "";
  const deadline = Date.now() + timeoutMs;

  const failWith = async (message: string): Promise<never> => {
    try {
      await reader.cancel();
    } catch {
      // Ignore reader cancel failures.
    }
    throw new Error(`${message}\nChrome stderr:\n${output}`);
  };

  while (true) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      await failWith("Timed out waiting for Chrome DevTools endpoint");
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    const readResult = await Promise.race([
      reader.read(),
      new Promise<{ timeout: true }>((resolve) => {
        timer = setTimeout(() => resolve({ timeout: true }), remaining);
      }),
    ]);
    if (timer !== null) clearTimeout(timer);

    if ("timeout" in readResult && readResult.timeout) {
      await failWith("Timed out waiting for Chrome DevTools endpoint");
    }
    if (readResult.done) {
      await failWith("Chrome exited before DevTools endpoint was ready");
    }

    output += decoder.decode(readResult.value, { stream: true });
    const match = output.match(
      /DevTools listening on (ws:\/\/127\.0\.0\.1:(\d+)\/devtools\/browser\/[^\s]+)/,
    );
    if (match) {
      // Keep draining stderr so Chrome never blocks on a full pipe.
      void (async () => {
        try {
          while (!(await reader.read()).done) {
            // Drain remaining output.
          }
        } catch {
          // Ignore stream teardown errors.
        }
      })();
      return {
        browserWsUrl: match[1],
        debugPort: Number(match[2]),
      };
    }
  }
}

async function resolvePageWebSocketUrl(debugPort: number): Promise<string> {
  const listUrl = `http://127.0.0.1:${debugPort}/json/list`;
  const deadline = Date.now() + 5000;

  while (Date.now() <= deadline) {
    try {
      const response = await fetch(listUrl);
      if (response.ok) {
        const targets = await response.json();
        if (Array.isArray(targets)) {
          const page = targets.find(
            (target: any) =>
              target &&
              target.type === "page" &&
              typeof target.webSocketDebuggerUrl === "string",
          );
          if (page) return page.webSocketDebuggerUrl;
        }
      }
    } catch {
      // Chrome DevTools HTTP endpoint may not be ready yet.
    }
    await Bun.sleep(100);
  }

  const createResponse = await fetch(
    `http://127.0.0.1:${debugPort}/json/new?about:blank`,
    { method: "PUT" },
  );
  if (!createResponse.ok) {
    throw new Error(
      `Unable to locate or create a Chrome page target (HTTP ${createResponse.status})`,
    );
  }
  const created = await createResponse.json();
  if (
    !created ||
    typeof (created as any).webSocketDebuggerUrl !== "string"
  ) {
    throw new Error("Chrome page target did not expose webSocketDebuggerUrl");
  }
  return (created as any).webSocketDebuggerUrl;
}

async function evaluate(client: CdpClient, expression: string): Promise<any> {
  const response = await client.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (response && response.exceptionDetails) {
    const details = response.exceptionDetails;
    const text =
      details.exception?.description ||
      details.exception?.value ||
      details.text ||
      "unknown evaluation error";
    throw new Error(`Runtime.evaluate failed: ${text}`);
  }
  return response?.result?.value;
}

async function waitForValue(
  client: CdpClient,
  expression: string,
  timeoutMs: number,
  label: string,
): Promise<any> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await evaluate(client, expression);
    if (value) return value;
    await Bun.sleep(50);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

function chromeMockBootstrap() {
  const pagePath = window.location.pathname || "";
  const isOptions = pagePath.indexOf("options") !== -1;
  const store = isOptions
    ? {
        port: 18923,
        model: "mock/retired-model",
        targetLang: "Simplified Chinese",
        displayMode: "bilingual",
      }
    : {
        port: 18923,
        model: "mock/model-a",
        targetLang: "Simplified Chinese",
        displayMode: "bilingual",
      };

  const runtimeMessageListeners = [];
  const storageChangeListeners = [];

  const originalRemoveChild = Node.prototype.removeChild;
  window.__removeChildCalls = 0;
  Node.prototype.removeChild = function (child) {
    window.__removeChildCalls += 1;
    return originalRemoveChild.call(this, child);
  };

  function noopEvent() {
    return {
      addListener: function () {},
      removeListener: function () {},
      hasListener: function () {
        return false;
      },
    };
  }

  function buildTranslateResponse(texts) {
    if (window.__failTranslations) {
      return {
        ok: false,
        code: "MODEL_UNAVAILABLE",
        error: '模型不可用 <img src=x onerror="window.__xss=1">',
      };
    }
    const list = Array.isArray(texts) ? texts : [];
    const translations = list.map(function (text) {
      if (typeof text !== "string") return "";
      if (text.indexOf("Heading About Local Translation") !== -1) {
        return "关于本地翻译的标题";
      }
      if (
        text.indexOf("official guide") !== -1 ||
        text.indexOf("Read the") !== -1
      ) {
        return '译文内容 <img src=x onerror="window.__xss=1">';
      }
      if (text.indexOf("First list item") !== -1) {
        return "带实用英文内容的列表项";
      }
      if (text.indexOf("Untranslated paragraph") !== -1) {
        return "";
      }
      if (text.indexOf("triggers a fatal") !== -1) {
        return "触发致命错误的段落";
      }
      return "";
    });
    return {
      ok: true,
      translations: translations,
      meta: { translated: translations.length },
    };
  }

  function handleRuntimeMessage(message) {
    const type = message && message.type;
    if (isOptions) {
      if (type === "CHECK_HEALTH") {
        return Promise.resolve({
          ok: true,
          data: {
            status: "ok",
            bridgeVersion: "0.0.9",
            protocolVersion: 1,
            piVersion: "1.11.0",
            modelCount: 2,
          },
        });
      }
      if (type === "LIST_MODELS") {
        return Promise.resolve({
          ok: true,
          data: {
            models: [
              {
                id: "mock/model-a",
                provider: "mock",
                model: "model-a",
                context: "128k",
                thinking: false,
              },
              {
                id: "mock/model-b",
                provider: "mock",
                model: "model-b",
                context: "1M",
                thinking: true,
              },
            ],
          },
        });
      }
      return Promise.resolve({ ok: true });
    }
    if (type === "TRANSLATE_BATCH") {
      return Promise.resolve(buildTranslateResponse(message.texts));
    }
    return Promise.resolve({ ok: true });
  }

  const storageArea = {
    get: function (defaults) {
      const result = Object.assign({}, defaults || {}, store);
      return Promise.resolve(result);
    },
    set: function (partial) {
      const changes = {};
      Object.keys(partial || {}).forEach(function (key) {
        changes[key] = { oldValue: store[key], newValue: partial[key] };
        store[key] = partial[key];
      });
      storageChangeListeners.forEach(function (listener) {
        try {
          listener(changes, "local");
        } catch (_) {
          // Ignore listener errors.
        }
      });
      return Promise.resolve();
    },
  };

  const mockChrome = {
    storage: {
      local: storageArea,
      onChanged: {
        addListener: function (listener) {
          storageChangeListeners.push(listener);
        },
        removeListener: function (listener) {
          const index = storageChangeListeners.indexOf(listener);
          if (index !== -1) storageChangeListeners.splice(index, 1);
        },
      },
    },
    runtime: {
      lastError: undefined,
      getManifest: function () {
        return { version: "0.1.0", version_name: "0.1.0" };
      },
      onMessage: {
        addListener: function (listener) {
          runtimeMessageListeners.push(listener);
        },
        removeListener: function (listener) {
          const index = runtimeMessageListeners.indexOf(listener);
          if (index !== -1) runtimeMessageListeners.splice(index, 1);
        },
      },
      sendMessage: function (message) {
        return handleRuntimeMessage(message);
      },
      openOptionsPage: function () {
        return Promise.resolve();
      },
      onInstalled: noopEvent(),
      onStartup: noopEvent(),
    },
    tabs: {
      sendMessage: function () {
        return Promise.resolve();
      },
    },
    contextMenus: {
      removeAll: function () {
        return Promise.resolve();
      },
      create: function (_props, callback) {
        if (typeof callback === "function") callback();
        return "menu";
      },
      update: function () {
        return Promise.resolve();
      },
      onClicked: noopEvent(),
    },
    action: {
      onClicked: noopEvent(),
    },
  };

  try {
    Object.defineProperty(window, "chrome", {
      value: mockChrome,
      configurable: true,
      writable: true,
    });
  } catch (_) {
    try {
      window.chrome = mockChrome;
    } catch (_) {
      // Leave existing chrome global untouched if it cannot be replaced.
    }
  }

  window.__triggerMessage = function (message) {
    return new Promise(function (resolve) {
      if (runtimeMessageListeners.length === 0) {
        resolve(undefined);
        return;
      }
      let responded = false;
      const sendResponse = function (value) {
        if (responded) return;
        responded = true;
        resolve(value);
      };
      for (let i = 0; i < runtimeMessageListeners.length; i += 1) {
        try {
          runtimeMessageListeners[i](message, {}, sendResponse);
        } catch (err) {
          if (!responded) {
            responded = true;
            resolve({ ok: false, error: String(err) });
          }
          return;
        }
      }
      if (!responded) {
        setTimeout(function () {
          if (!responded) {
            responded = true;
            resolve(undefined);
          }
        }, 0);
      }
    });
  };
}

const ARTICLE_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Local Translation Fixture</title>
    <style>
      body { margin: 0; padding: 24px; font-family: sans-serif; background: #ffffff; color: #0f172a; }
      ul { margin: 12px 0; padding-left: 24px; }
    </style>
  </head>
  <body>
    <h1 id="title" style="font-size: 32px; line-height: 40px;">Heading About Local Translation</h1>
    <p id="para" style="font-size: 16px; line-height: 24px;">Read the <a id="inline-link" href="https://example.com/guide">official guide</a> for browser details.</p>
    <ul>
      <li id="item" style="font-size: 18px; line-height: 28px;">First list item with useful English content.</li>
    </ul>
    <pre><code id="code-block">const shouldSkipThisCodeBlock = true;</code></pre>
    <p id="untranslated" style="font-size: 16px;">Untranslated paragraph stays visible always.</p>
    <script src="/content.js"></script>
  </body>
</html>
`;

describe.skipIf(skipBrowserTest)(
  "Headless Chrome 159 CDP real-engine verification (W11)",
  () => {
    test("W11: verifies bilingual display, non-destructive replace typography/links, XSS safety, and options.html rendering via native CDP WebSocket", async () => {
      if (!existsSync(chromeBinary)) {
        throw new Error(
          `Chrome binary not found at "${chromeBinary}". Install Chrome or set CHROME_BIN, or set PI_SKIP_BROWSER_TEST=1 to skip W11.`,
        );
      }

      const tempRoot = mkdtempSync(path.join(tmpdir(), "pi-w11-"));
      const buildDir = path.join(tempRoot, "chrome");
      const profileDir = path.join(tempRoot, "profile");
      let client: CdpClient | null = null;
      let chromeProc: ReturnType<typeof Bun.spawn> | null = null;
      let server: ReturnType<typeof Bun.serve> | null = null;

      try {
        mkdirSync(profileDir, { recursive: true });
        await buildExtension({
          target: "chrome",
          outDir: buildDir,
          zip: false,
        });

        server = Bun.serve({
          hostname: "127.0.0.1",
          port: 0,
          fetch(request) {
            const url = new URL(request.url);
            const pathname = url.pathname;

            if (pathname === "/article.html") {
              return new Response(ARTICLE_HTML, {
                headers: { "Content-Type": "text/html; charset=utf-8" },
              });
            }
            if (pathname === "/options.html") {
              return new Response(
                readFileSync(path.join(buildDir, "options.html")),
                {
                  headers: { "Content-Type": "text/html; charset=utf-8" },
                },
              );
            }
            if (pathname === "/content.js" || pathname === "/options.js") {
              return new Response(
                readFileSync(path.join(buildDir, pathname.slice(1))),
                {
                  headers: {
                    "Content-Type": "text/javascript; charset=utf-8",
                  },
                },
              );
            }
            if (/^\/icons\/icon-(16|32|48|128)\.png$/.test(pathname)) {
              return new Response(
                readFileSync(path.join(buildDir, pathname.slice(1))),
                {
                  headers: { "Content-Type": "image/png" },
                },
              );
            }
            return new Response("Not Found", { status: 404 });
          },
        });

        const baseUrl = `http://127.0.0.1:${server.port}`;

        chromeProc = Bun.spawn(
          [
            chromeBinary,
            "--headless=new",
            "--remote-debugging-port=0",
            `--user-data-dir=${profileDir}`,
            "--no-first-run",
            "--no-default-browser-check",
            "--disable-gpu",
            "--disable-extensions",
            "about:blank",
          ],
          {
            stdin: "ignore",
            stdout: "ignore",
            stderr: "pipe",
          },
        );

        const { debugPort } = await waitForDevToolsEndpoint(chromeProc);
        const pageWsUrl = await resolvePageWebSocketUrl(debugPort);
        client = await openCdpClient(pageWsUrl);

        const exceptions: string[] = [];
        client.on("Runtime.exceptionThrown", (params) => {
          const details = params?.exceptionDetails;
          const description =
            details?.exception?.description ||
            details?.exception?.value ||
            details?.text ||
            "Uncaught exception";
          exceptions.push(String(description));
        });

        await client.send("Runtime.enable");
        await client.send("Page.enable");
        await client.send("Page.addScriptToEvaluateOnNewDocument", {
          source: `(${chromeMockBootstrap.toString()})();`,
        });

        // ===== Test 1: article.html with real built content.js =====
        await client.navigate(`${baseUrl}/article.html`);
        await waitForValue(
          client,
          'typeof window.__triggerMessage === "function"',
          5000,
          "content script mock bridge",
        );

        await evaluate(
          client,
          `window.__triggerMessage({ type: "TOGGLE_TRANSLATE" })`,
        );
        await waitForValue(
          client,
          `Boolean(
            document.querySelector("#title .pi-trans-node") &&
            document.querySelector("#para .pi-trans-node") &&
            document.querySelector("#item .pi-trans-node")
          )`,
          8000,
          "bilingual translations",
        );

        const bilingualState = JSON.parse(
          await evaluate(
            client,
            `JSON.stringify((() => {
              const titleTrans = document.querySelector("#title .pi-trans-node");
              const itemTrans = document.querySelector("#item .pi-trans-node");
              const untranslated = document.getElementById("untranslated");
              return {
                titleDisplay: titleTrans ? getComputedStyle(titleTrans).display : "",
                itemDisplay: itemTrans ? getComputedStyle(itemTrans).display : "",
                codeHasNode: Boolean(document.querySelector("#code-block .pi-trans-node")),
                preHasNode: Boolean(document.querySelector("pre .pi-trans-node")),
                untranslatedHasNode: Boolean(document.querySelector("#untranslated .pi-trans-node")),
                untranslatedHasAttr: untranslated ? untranslated.hasAttribute("data-pi-trans-has-node") : true,
              };
            })())`,
          ),
        );
        expect(bilingualState.titleDisplay).toBe("block");
        expect(bilingualState.itemDisplay).toBe("block");
        expect(bilingualState.codeHasNode).toBe(false);
        expect(bilingualState.preHasNode).toBe(false);
        expect(bilingualState.untranslatedHasNode).toBe(false);
        expect(bilingualState.untranslatedHasAttr).toBe(false);

        await evaluate(
          client,
          `window.__triggerMessage({ type: "SET_DISPLAY_MODE", displayMode: "replace" })`,
        );
        await waitForValue(
          client,
          `document.documentElement.getAttribute("data-pi-display-mode") === "replace"`,
          3000,
          "replace display mode",
        );

        const replaceState = JSON.parse(
          await evaluate(
            client,
            `JSON.stringify((() => {
              const title = document.getElementById("title");
              const titleTrans = document.querySelector("#title .pi-trans-node");
              const itemTrans = document.querySelector("#item .pi-trans-node");
              const para = document.getElementById("para");
              const link = document.getElementById("inline-link");
              const untranslated = document.getElementById("untranslated");
              const titleStyle = getComputedStyle(titleTrans);
              const itemStyle = getComputedStyle(itemTrans);
              return {
                titleOrigFs: title.style.getPropertyValue("--pi-orig-fs"),
                titleOrigLh: title.style.getPropertyValue("--pi-orig-lh"),
                titleTransFontSize: titleStyle.fontSize,
                titleTransDisplay: titleStyle.display,
                itemTransFontSize: itemStyle.fontSize,
                itemTransDisplay: itemStyle.display,
                paraContainsLink: para.contains(link),
                linkDisplay: getComputedStyle(link).display,
                untranslatedFontSize: getComputedStyle(untranslated).fontSize,
                untranslatedHasAttr: untranslated.hasAttribute("data-pi-trans-has-node"),
                removeChildCalls: window.__removeChildCalls,
              };
            })())`,
          ),
        );
        expect(replaceState.titleOrigFs).toBe("32px");
        expect(replaceState.titleOrigLh).toBe("40px");
        expect(replaceState.titleTransFontSize).toBe("32px");
        expect(replaceState.titleTransDisplay).toBe("inline");
        expect(replaceState.itemTransFontSize).toBe("18px");
        expect(replaceState.itemTransDisplay).toBe("inline");
        expect(replaceState.paraContainsLink).toBe(true);
        expect(replaceState.linkDisplay).toBe("none");
        expect(replaceState.untranslatedFontSize).toBe("16px");
        expect(replaceState.untranslatedHasAttr).toBe(false);
        expect(replaceState.removeChildCalls).toBe(0);

        await evaluate(
          client,
          `window.__triggerMessage({ type: "TOGGLE_TRANSLATE" })`,
        );
        await waitForValue(
          client,
          `document.documentElement.classList.contains("pi-trans-hidden")`,
          3000,
          "hidden translation class",
        );

        const hiddenState = JSON.parse(
          await evaluate(
            client,
            `JSON.stringify((() => {
              const titleTrans = document.querySelector("#title .pi-trans-node");
              const para = document.getElementById("para");
              const link = document.getElementById("inline-link");
              return {
                titleTransDisplay: getComputedStyle(titleTrans).display,
                paraFontSize: getComputedStyle(para).fontSize,
                linkDisplay: getComputedStyle(link).display,
              };
            })())`,
          ),
        );
        expect(hiddenState.titleTransDisplay).toBe("none");
        expect(hiddenState.paraFontSize).toBe("16px");
        expect(hiddenState.linkDisplay).not.toBe("none");

        await evaluate(
          client,
          `(() => {
            window.__failTranslations = true;
            const p = document.createElement("p");
            p.id = "trigger-error";
            p.style.fontSize = "16px";
            p.textContent = "Another paragraph that triggers a fatal error.";
            document.body.appendChild(p);
            return true;
          })()`,
        );
        await evaluate(
          client,
          `window.__triggerMessage({ type: "TOGGLE_TRANSLATE" })`,
        );
        await waitForValue(
          client,
          `Boolean(document.querySelector(".pi-trans-error-banner"))`,
          8000,
          "fatal error banner",
        );

        const xssState = JSON.parse(
          await evaluate(
            client,
            `JSON.stringify((() => {
              const banner = document.querySelector(".pi-trans-error-banner");
              const title = banner ? banner.querySelector(".pi-trans-error-title") : null;
              return {
                bannerText: banner ? banner.textContent : "",
                bannerTitle: title ? title.textContent : "",
                imgCount: document.querySelectorAll("img").length,
                xssUndefined: typeof window.__xss === "undefined",
              };
            })())`,
          ),
        );
        expect(xssState.bannerText).toContain("MODEL_UNAVAILABLE");
        expect(xssState.bannerTitle).toContain("暂停");
        expect(xssState.imgCount).toBe(0);
        expect(xssState.xssUndefined).toBe(true);

        // ===== Test 2: options.html with real built options.js =====
        await client.navigate(`${baseUrl}/options.html`);
        await waitForValue(
          client,
          `(() => {
            const badge = document.getElementById("ext-version-badge");
            const bridge = document.getElementById("diag-bridge-version");
            const select = document.getElementById("model-select");
            if (!badge || !bridge || !select) return false;
            const hasUnavailable = Array.from(select.options || []).some(
              (option) => option.getAttribute("data-unavailable") === "true"
            );
            return (
              badge.textContent.trim() === "v0.1.0" &&
              bridge.textContent.trim() === "0.0.9" &&
              hasUnavailable &&
              select.getAttribute("aria-invalid") === "true"
            );
          })()`,
          8000,
          "options page diagnostics and model state",
        );

        const optionsState = JSON.parse(
          await evaluate(
            client,
            `JSON.stringify((() => {
              const badge = document.getElementById("ext-version-badge");
              const select = document.getElementById("model-select");
              const compat = document.getElementById("diag-compat-alert");
              const bridge = document.getElementById("diag-bridge-version");
              const protocol = document.getElementById("diag-protocol-version");
              const pi = document.getElementById("diag-pi-version");
              const unavailableOption = select
                ? Array.from(select.options).find(
                    (option) => option.getAttribute("data-unavailable") === "true"
                  )
                : null;
              return {
                badge: badge ? badge.textContent.trim() : "",
                ariaInvalid: select ? select.getAttribute("aria-invalid") : null,
                unavailableText: unavailableOption ? unavailableOption.textContent : "",
                compatSeverity: compat ? compat.getAttribute("data-severity") : null,
                compatText: compat ? compat.textContent : "",
                bridgeVersion: bridge ? bridge.textContent : "",
                protocolVersion: protocol ? protocol.textContent : "",
                piVersion: pi ? pi.textContent : "",
              };
            })())`,
          ),
        );
        expect(optionsState.badge).toBe("v0.1.0");
        expect(optionsState.ariaInvalid).toBe("true");
        expect(optionsState.unavailableText).toContain("（当前不可用）");
        expect(optionsState.compatSeverity).toBe("warn");
        expect(optionsState.compatText.length).toBeGreaterThan(0);
        expect(optionsState.compatText).toContain("0.0.9");
        expect(optionsState.bridgeVersion).toBe("0.0.9");
        expect(optionsState.protocolVersion).toBe("1");
        expect(optionsState.piVersion).toBe("1.11.0");

        expect(exceptions).toEqual([]);
      } finally {
        if (client) {
          try {
            client.close();
          } catch {
            // Ignore CDP close failures.
          }
        }
        if (chromeProc) {
          try {
            chromeProc.kill();
          } catch {
            // Ignore kill failures for an already exited process.
          }
          let exited = false;
          try {
            exited = await Promise.race([
              chromeProc.exited.then(() => true),
              Bun.sleep(3000).then(() => false),
            ]);
          } catch {
            exited = true;
          }
          if (!exited) {
            try {
              chromeProc.kill("SIGKILL");
            } catch {
              // Ignore kill failures.
            }
            try {
              await chromeProc.exited;
            } catch {
              // Ignore wait failures.
            }
          }
        }
        if (server) {
          try {
            await server.stop(true);
          } catch {
            try {
              server.stop();
            } catch {
              // Ignore server stop failures.
            }
          }
        }
        try {
          rmSync(tempRoot, { recursive: true, force: true });
        } catch {
          // Ignore cleanup failures.
        }
      }
    });
  },
);
