import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { CONTENT_MESSAGES } from "../extension/core/i18n.js";
import { SELECTION_POPOVER_STYLES } from "../extension/core/selection-popover-styles.js";
import { buildExtension } from "../scripts/build-extension.ts";

const skipBrowserTest = process.env.PI_SKIP_BROWSER_TEST === "1";

type BrowserTarget = "chrome" | "edge";

function resolveBrowserTarget(): BrowserTarget {
  const raw = process.env.PI_BROWSER_TARGET?.trim() || "chrome";
  if (raw === "chrome" || raw === "edge") return raw;
  throw new Error(
    `Unsupported PI_BROWSER_TARGET "${raw}": expected "chrome" or "edge".`,
  );
}

function resolveChromiumBinary(target: BrowserTarget): string | null {
  if (target === "edge") {
    const envBin =
      process.env.EDGE_BIN?.trim() || process.env.CHROME_BIN?.trim();
    if (envBin) return envBin;
    for (const name of [
      "microsoft-edge",
      "microsoft-edge-stable",
      "microsoft-edge-beta",
    ]) {
      const found = Bun.which(name);
      if (found) return found;
    }
    const macPath =
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge";
    return existsSync(macPath) ? macPath : null;
  }
  const envBin = process.env.CHROME_BIN?.trim();
  if (envBin) return envBin;
  for (const name of [
    "google-chrome",
    "google-chrome-stable",
    "chromium",
    "chromium-browser",
  ]) {
    const found = Bun.which(name);
    if (found) return found;
  }
  const macPath =
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  return existsSync(macPath) ? macPath : null;
}

const browserTarget = resolveBrowserTarget();
const chromiumBinary = resolveChromiumBinary(browserTarget);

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
        reject(new Error(`Timed out waiting for event ${label ?? method}`));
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
  timeoutMs = 45000,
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
  if (!created || typeof (created as any).webSocketDebuggerUrl !== "string") {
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
  if (response?.exceptionDetails) {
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

function makeSilentWavBytes(sampleCount = 200, sampleRate = 8000): Uint8Array {
  const dataSize = sampleCount * 2;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i += 1)
      view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);
  return new Uint8Array(buf);
}

const SILENT_WAV_BYTES = makeSilentWavBytes();
const SILENT_WAV_BASE64 = Buffer.from(SILENT_WAV_BYTES).toString("base64");

function chromeMockBootstrap(silentWavBase64, contentMessages, popoverStyles) {
  const pagePath = window.location.pathname || "";
  const isOptions = pagePath.indexOf("options") !== -1;
  const store = isOptions
    ? {
        provider: "minimax-cn",
        model: "MiniMax-M3.1-Flash",
        apiKey: "sk-test-minimax",
        baseUrl: "",
        targetLang: "Simplified Chinese",
      }
    : {
        provider: "",
        model: "",
        apiKey: "",
        baseUrl: "",
        targetLang: "Simplified Chinese",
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
      addListener: () => {},
      removeListener: () => {},
      hasListener: () => false,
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
    if (!Array.isArray(window.__sentTexts)) window.__sentTexts = [];
    for (let i = 0; i < list.length; i += 1) {
      window.__sentTexts.push(list[i]);
    }
    const translations = list.map((text) => {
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
      if (text.indexOf("Sponsor profile description") !== -1) {
        return "弹性行列表项译文";
      }
      if (text.indexOf("Tight Heading Line Height") !== -1) {
        return "紧凑行高标题译文";
      }
      if (text.indexOf("JavaScript Guide") !== -1) {
        return "JavaScript 指南";
      }
      if (text.indexOf("Installation Guide") !== -1) {
        return "安装指南";
      }
      if (text.indexOf("Getting Started") !== -1) {
        return "快速开始";
      }
      if (text.indexOf("Product Features") !== -1) {
        return "产品特性";
      }
      if (text === "Product") {
        return "产品";
      }
      if (text.indexOf("Community") !== -1) {
        return "<i0><v1/>社区</i0>";
      }
      if (text.indexOf("Guides") !== -1 && text.indexOf("39") !== -1) {
        return "<i0>指南</i0><i1>39</i1>";
      }
      if (text.indexOf("Talos Engine") !== -1) {
        return "<v0/>Talos 引擎";
      }
      if (text.indexOf("Object-oriented comparison") !== -1) {
        return "表格正文单元格译文";
      }
      if (text.indexOf("qualms with this app") !== -1) {
        return "评论首段裸文本译文";
      }
      if (text.indexOf("Second comment paragraph") !== -1) {
        return "评论第二段译文";
      }
      if (text.indexOf("Frontier AI arrives") !== -1) {
        return "HN 首页标题译文";
      }
      if (text === "Setup") {
        return "安装配置";
      }
      if (text === "Feature") {
        return "功能特性";
      }
      if (text.indexOf("Simple table summary") !== -1) {
        return "正文外表格译文";
      }
      if (text.indexOf("Modern single-page apps") !== -1) {
        return "SPA 叶子 div 译文";
      }
      if (text.indexOf("Paragraph living inside an open shadow") !== -1) {
        return "Shadow DOM 段落译文";
      }
      if (text.indexOf("Initial mutable paragraph") !== -1) {
        return "初始可变段落译文";
      }
      if (text.indexOf("Updated mutable paragraph") !== -1) {
        return "已更新的可变段落译文";
      }
      if (text.indexOf("Short English doc intro paragraph") !== -1) {
        return "带 em 外边距的说明段落";
      }
      if (text.indexOf("Model configuration description") !== -1) {
        return "嵌套表格单元格译文";
      }
      if (text === "Last pushed") {
        return "最后推送";
      }
      if (text === "Multi-platform") {
        return "多平台";
      }
      if (text.indexOf("Run this in a sandbox") !== -1) {
        return "在沙箱中运行";
      }
      if (
        text.indexOf("Learn more about") !== -1 &&
        text.indexOf("sbx") !== -1
      ) {
        return "了解 <c0>docker</c0> <c1>sbx</c1> 的更多信息";
      }
      if (text === "Why") {
        return "为什么";
      }
      if (text === "Overview") {
        return "概览";
      }
      if (text === "What is a Container") {
        return "什么是容器";
      }
      if (text.indexOf("Footer Privacy Policy") !== -1) {
        return "页脚隐私政策";
      }
      if (text.indexOf("Sign in") !== -1) {
        return "登录";
      }
      if (text.indexOf("Sign up") !== -1) {
        return "注册";
      }
      if (text === "Notifications") {
        return "通知";
      }
      if (text.indexOf("Search") !== -1 && text.indexOf("Docker Hub") !== -1) {
        return "搜索 <c0>Docker Hub</c0> ⌘K";
      }
      if (
        text.indexOf("Docker Desktop") !== -1 &&
        text.indexOf("Kubernetes") !== -1 &&
        text.indexOf("workloads") !== -1
      ) {
        return "<c0>Docker Desktop</c0> 运行 <c1>Kubernetes</c1> 工作负载。";
      }
      if (text.indexOf("Footer Navigation") !== -1) {
        return "页脚导航";
      }
      if (text.indexOf("Cookies Settings") !== -1) {
        return "Cookie 设置";
      }
      if (text.indexOf("Useful guide explaining permissions") !== -1) {
        return "说明权限的实用指南 <v0/>";
      }
      if (text.indexOf("to apply your changes") !== -1) {
        return "点击 <v0/> 以应用更改。";
      }
      if (text.indexOf("Your settings have been saved") !== -1) {
        return "您的设置已保存。<v0/>";
      }
      if (text.indexOf("Enable dark mode automatically") !== -1) {
        return "自动启用深色模式 <v0/>";
      }
      if (text.indexOf("Optional feedback") !== -1) {
        return "可选反馈 <v0/> 填写";
      }
      if (text.indexOf("Copy token") !== -1) {
        return "复制令牌 <v0/>";
      }
      if (text.indexOf("Item title before list") !== -1) {
        return "<v0/> 列表前标题";
      }
      if (text === "Submit only") {
        return "仅提交";
      }
      if (text === "Save action") {
        return "保存操作";
      }
      if (text === "Copy action") {
        return "复制操作";
      }
      if (text === "Expand item") {
        return "展开项";
      }
      if (text.indexOf("Icon button download") !== -1) {
        return "图标下载";
      }
      if (text.indexOf("Wrapped icon upload") !== -1) {
        return "包裹图标上传";
      }
      if (text.indexOf("CSS icon save") !== -1) {
        return "样式图标保存";
      }
      if (text.indexOf("Prompt text inside an em-padded") !== -1) {
        return "带 em 内边距的单元格提示词";
      }
      if (text.indexOf("Scattered Pebbles") !== -1) {
        return "散落的鹅卵石";
      }
      if (text.indexOf("Initial replace-mode mutable") !== -1) {
        return "替换模式初始可变文本";
      }
      if (text.indexOf("Updated replace-mode mutable") !== -1) {
        return "替换模式更新后文本";
      }
      if (text.indexOf("paste the full") !== -1) {
        return '你需要粘贴完整的 <i0>提示词</i0> 并查看 <i1>文档</i1> 配合 <c2>鹅卵石</c2> <img src=x onerror="window.__xss=1">。';
      }
      if (text.indexOf("7 objects:") !== -1) {
        return "7 个对象：<c0>GEO-pebble</c0>、<c1>GEO-pebble.001</c1><v2/>完成。";
      }
      if (text.indexOf("Untranslated paragraph") !== -1) {
        return "";
      }
      if (text.indexOf("triggers a fatal") !== -1) {
        return "触发致命错误的段落";
      }
      return "兜底译文";
    });
    return {
      ok: true,
      translations: translations,
      meta: { translated: translations.length },
    };
  }

  function handleRuntimeMessage(message) {
    const type = message?.type;
    if (isOptions) {
      if (type === "TEST_CONNECTION") {
        return Promise.resolve({
          ok: false,
          code: "AUTH_ERROR",
          error: 'API Key 无效 <img src=x onerror="window.__xss=1">',
        });
      }
      if (type === "LIST_MODELS") {
        return Promise.resolve({
          ok: true,
          provider: message.aiConfig?.provider,
          baseUrl: message.aiConfig?.baseUrl || "",
          fetchedAt: Date.now(),
          models: [
            {
              id: "MiniMax-M3.1-Flash",
              name: "MiniMax M3.1 Flash",
              contextWindow: 1000000,
              maxTokens: 16384,
            },
            {
              id: "MiniMax-M4-Live-Preview",
              name: 'Live Preview <img src=x onerror="window.__xss=1">',
              contextWindow: 512000,
              maxTokens: 32768,
            },
          ],
        });
      }
      return Promise.resolve({ ok: true });
    }
    if (type === "GET_CONTENT_COPY") {
      const locale =
        message?.locale && contentMessages[message.locale]
          ? message.locale
          : "zh-CN";
      return Promise.resolve({
        ok: true,
        messages: contentMessages[locale],
        styles: popoverStyles,
      });
    }
    if (type === "SPEAK_TEXT") {
      window.__lastSpeakRequest = message;
      if (window.__holdSpeak) {
        return new Promise((resolve) => {
          const payload = {
            ok: true,
            audioBase64: silentWavBase64,
            mimeType: "audio/wav",
            cacheHit: false,
          };
          window.__resolveSpeakSuccess = () => resolve(payload);
          window.__resolveSpeakError = () =>
            resolve({
              ok: false,
              code: "UPSTREAM_ERROR",
              error: "TTS failed in test",
            });
        });
      }
      return Promise.resolve({
        ok: true,
        audioBase64: silentWavBase64,
        mimeType: "audio/wav",
        cacheHit: false,
      });
    }
    if (type === "SAVE_SELECTION_POPUP_SIZE") {
      store.selectionPopupWidth = message.width;
      store.selectionPopupHeight = message.height;
      if (message.chatWidth != null)
        store.selectionChatWidth = message.chatWidth;
      return Promise.resolve({
        ok: true,
        selectionPopupWidth: message.width,
        selectionPopupHeight: message.height,
        selectionChatWidth: message.chatWidth,
      });
    }
    if (type === "FOLLOW_UP_STUDY") {
      window.__lastFollowUpRequest = message;
      const first = String(message.question || "").includes("再举个例子");
      return Promise.resolve({
        ok: true,
        answer: first
          ? "**补充说明**：再举个例子\n\n- 要点一\n- 要点二\n\n`yield` 关键字"
          : `补充说明：${message.question}`,
        ...(first
          ? {
              webSearch: {
                searches: [
                  { query: "yield keyword", resultCount: 2, results: [] },
                ],
                sources: [
                  {
                    title: "Example <b>Source</b>",
                    url: "https://www.example.com/docs",
                    snippet: 'Snippet <img src=x onerror="window.__xss=1">',
                  },
                ],
              },
            }
          : {}),
      });
    }
    if (type === "TRANSLATE_BATCH") {
      return Promise.resolve(buildTranslateResponse(message.texts));
    }
    if (type === "TRANSLATE_SELECTION_STUDY") {
      window.__lastStudyRequest = message;
      if (message.text === "apple") {
        return Promise.resolve({
          ok: true,
          translation: "苹果",
          study: null,
        });
      }
      if (message.text === "forsook") {
        return Promise.resolve({
          ok: true,
          translation: "抛弃",
          study: {
            pos: "v. → forsake",
            sections: [
              {
                key: "nuance",
                label: "用法",
                text: "书面语动词过去式",
              },
            ],
          },
        });
      }
      if (String(message.text || "").includes("ship on time")) {
        return Promise.resolve({
          ok: true,
          translation: "团队不仅按时交付，还将延迟减半。",
          study: {
            hideTerm: true,
            sections: [
              {
                key: "structure",
                label: "结构",
                text: 'Not only 句首倒装 <img src=x onerror="window.__xss=1">',
              },
              {
                key: "expressions",
                label: "关键词",
                text: "ship on time — 按时交付",
              },
            ],
          },
        });
      }
      return Promise.resolve({
        ok: true,
        translation: "无处不在的",
        study: {
          phonetic: "/juːˈbɪkwɪtəs/",
          pos: "adj.",
          sections: [
            {
              key: "parts",
              label: "构词",
              text: 'ubique + -ous <img src=x onerror="window.__xss=1">',
            },
            {
              key: "example",
              label: "例句",
              text: "Ads are ubiquitous.\n广告无处不在。\n\nCloud storage is ubiquitous.\n云存储无处不在。",
            },
            {
              key: "collocations",
              label: "搭配",
              text: "become ubiquitous · ubiquitous computing",
            },
          ],
        },
      });
    }
    return Promise.resolve({ ok: true });
  }

  const storageArea = {
    get: (defaults) => {
      const result = Object.assign({}, defaults || {}, store);
      return Promise.resolve(result);
    },
    set: (partial) => {
      const changes = {};
      Object.keys(partial || {}).forEach((key) => {
        changes[key] = { oldValue: store[key], newValue: partial[key] };
        store[key] = partial[key];
      });
      storageChangeListeners.forEach((listener) => {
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
        addListener: (listener) => {
          storageChangeListeners.push(listener);
        },
        removeListener: (listener) => {
          const index = storageChangeListeners.indexOf(listener);
          if (index !== -1) storageChangeListeners.splice(index, 1);
        },
      },
    },
    runtime: {
      lastError: undefined,
      getManifest: () => ({ version: "0.6.0", version_name: "0.6.0" }),
      onMessage: {
        addListener: (listener) => {
          runtimeMessageListeners.push(listener);
        },
        removeListener: (listener) => {
          const index = runtimeMessageListeners.indexOf(listener);
          if (index !== -1) runtimeMessageListeners.splice(index, 1);
        },
      },
      sendMessage: (message) => handleRuntimeMessage(message),
      openOptionsPage: () => Promise.resolve(),
      onInstalled: noopEvent(),
      onStartup: noopEvent(),
    },
    tabs: {
      sendMessage: () => Promise.resolve(),
    },
    contextMenus: {
      removeAll: () => Promise.resolve(),
      create: (_props, callback) => {
        if (typeof callback === "function") callback();
        return "menu";
      },
      update: () => Promise.resolve(),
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

  window.__hasMessageListeners = () => runtimeMessageListeners.length > 0;
  window.__triggerMessage = (message) =>
    new Promise((resolve) => {
      if (runtimeMessageListeners.length === 0) {
        resolve(undefined);
        return;
      }
      let responded = false;
      let asyncKeepAlive = false;
      const sendResponse = (value) => {
        if (responded) return;
        responded = true;
        resolve(value);
      };
      for (let i = 0; i < runtimeMessageListeners.length; i += 1) {
        try {
          if (runtimeMessageListeners[i](message, {}, sendResponse) === true) {
            asyncKeepAlive = true;
          }
        } catch (err) {
          if (!responded) {
            responded = true;
            resolve({ ok: false, error: String(err) });
          }
          return;
        }
      }
      if (!responded && !asyncKeepAlive) {
        setTimeout(() => {
          if (!responded) {
            responded = true;
            resolve(undefined);
          }
        }, 0);
      }
    });
}

const ARTICLE_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Local Translation Fixture</title>
    <style>
      body { margin: 0; padding: 24px; font-family: sans-serif; background: #ffffff; color: #0f172a; }
      ul { margin: 12px 0; padding-left: 24px; }
      .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
      .em-doc p { margin: 1em 0; font-size: 16px; line-height: 1.25; letter-spacing: -0.02em; }
      .em-doc table td, .em-doc table th { padding: 0.5em 0.75em; font-size: 14px; line-height: normal; }
    </style>
  </head>
  <body>
    <h1 id="title" style="font-size: 32px; line-height: 40px;">Heading About Local Translation</h1>
    <h2 id="short-heading" style="font-size: 20px; line-height: 28px;">Setup</h2>
    <h2 id="sr-heading" class="sr-only">Hidden Navigation Menu Heading</h2>
    <h2 id="clip-heading" style="position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0);">Clipped Repository Heading</h2>
    <h2 id="tight-lh" style="font-size: 35px; line-height: 28px;">Tight Heading Line Height</h2>
    <ol aria-label="Breadcrumb"><li id="crumb-item" style="display: flex;">JavaScript Guide</li></ol>
    <nav aria-label="Table of contents"><ul><li id="toc-item">Installation Guide</li></ul></nav>
    <aside class="docs-sidebar"><div class="sidebar-nav"><a id="side-link" href="#guide">Getting Started</a></div></aside>
    <nav class="sidebar" aria-label="Documentation">
      <details class="sidebar-toggle" open="">
        <summary id="docs-sidebar-summary" style="display: none;">Browse docs</summary>
        <ul class="area-list">
          <li class="area" id="docs-sidebar-area" style="display: flex; justify-content: space-between; gap: 8px; width: 220px;"><a id="docs-sidebar-link" href="#guides">Guides</a><span class="count" id="docs-sidebar-count">39</span></li>
        </ul>
      </details>
    </nav>
    <header>
      <a id="header-brand" href="#home" style="display: inline-flex; align-items: center; gap: 10px;"><svg class="brand-mark" viewBox="0 0 20 24" width="20" height="24" aria-hidden="true"></svg><span>Talos Engine</span></a>
      <button id="search-button" type="button">Search Docker Hub ⌘K</button>
      <a id="header-login" href="/login">Sign in</a>
      <a id="header-signup" href="https://app.docker.com/signup">Sign up</a>
      <nav aria-label="Main navigation"><ul><li id="header-nav-item">Product Features</li></ul></nav>
      <nav class="site-nav" aria-label="Main">
        <ul>
          <li class="drop"><details><summary id="header-drop-summary">Product</summary></details></li>
          <li id="header-discord-item"><a id="header-discord-link" href="#discord"><svg class="discord-mark" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"></svg>Community</a></li>
        </ul>
      </nav>
      <details class="menu" style="display: none;">
        <nav class="menu-panel" aria-label="Main (menu)"><ul><li id="header-mobile-menu-item">Mobile Menu Item</li></ul></nav>
      </details>
    </header>
    <footer>
      <section aria-labelledby="footer-why-heading">
        <h6 id="footer-why-heading">Why</h6>
        <a id="footer-overview" href="https://www.docker.com/why-docker" target="_blank" rel="noopener noreferrer">Overview</a>
        <a id="footer-what" href="https://www.docker.com/resources/what-container" target="_blank" rel="noopener noreferrer">What is a Container</a>
        <a id="footer-desktop" href="https://www.docker.com/products/docker-desktop" target="_blank" rel="noopener noreferrer">Docker Desktop</a>
      </section>
      <p id="footer-item">Footer Privacy Policy</p>
      <nav aria-label="Footer navigation"><ul><li id="footer-nav-item">Footer Navigation</li></ul></nav>
      <button id="footer-cookies" type="button">Cookies Settings</button>
    </footer>
    <ul class="pager"><li id="prev-item"><a rel="prev" href="#prev">Previous Chapter</a></li></ul>
    <ul class="actions"><li id="action-item"><button>Notifications</button><span>15k</span></li></ul>
    <p id="para" style="font-size: 16px; line-height: 24px;">Read the <a id="inline-link" href="https://example.com/guide">official guide</a> for browser details.</p>
    <ul>
      <li id="item" style="font-size: 18px; line-height: 28px;">First list item with useful English content.</li>
      <li id="flex-item" style="display: flex; flex-direction: row; gap: 8px; font-size: 16px; line-height: 24px;"><span>Sponsor profile description text.</span></li>
    </ul>
    <pre><code id="code-block">const shouldSkipThisCodeBlock = true;</code></pre>
    <p id="untranslated" style="font-size: 16px;">Untranslated paragraph stays visible always.</p>
    <p id="mutable-para" style="font-size: 16px;">Initial mutable paragraph text.</p>
    <div id="spa-card" style="font-size: 15px;">Modern single-page apps render prose inside div wrappers.</div>
    <div id="shadow-host"></div>
    <section class="em-doc">
      <p id="em-para">Short English doc intro paragraph with em margins.</p>
      <p id="mutable-replace-para" style="font-size: 16px;">Initial replace-mode mutable text.</p>
      <p id="rich-para" style="font-size: 16px;">You need to paste the full <strong class="hl-bold">Prompt</strong> and check <a id="rich-link" href="https://example.com/mcp" style="color: rgb(9, 105, 218);">the docs</a> with <code class="hl-code" style="font-family: monospace; background: rgb(241, 245, 249);">pebbles</code>.</p>
      <table>
        <tbody>
          <tr>
            <td id="em-td-prompt">Prompt text inside an em-padded table cell.</td>
            <td id="em-td-link"><a id="em-cell-link" href="https://example.com/demo.blend" style="color: rgb(9, 105, 218); text-decoration: underline;">Scattered Pebbles</a></td>
            <td id="rich-code-td">7 objects: <code class="hl-code">GEO-pebble</code>, <code class="hl-code">GEO-pebble.001</code><br>Done.</td>
            <td id="pure-code-td"><code class="hl-code">GRP-rocks</code> → <code class="hl-code">GRP-pebble</code></td>
          </tr>
        </tbody>
      </table>
    </section>
    <table id="outside-table">
      <thead><tr><th id="tbl-num-th">2026</th></tr></thead>
      <tbody><tr><td id="outside-td">Simple table summary outside article container.</td></tr></tbody>
    </table>
    <table id="wrapped-td-table">
      <tbody>
        <tr>
          <td id="wrapped-td"><div class="cell-wrap"><span id="wrapped-td-text" class="cell-text">Model configuration description text inside nested wrappers.</span></div></td>
        </tr>
      </tbody>
    </table>
    <div><span id="short-label" data-slot="section-label">Last pushed</span></div>
    <div><span id="hyphen-label" class="badge">Multi-platform</span></div>
    <div id="cta-card">
      <h4>Try this kit heading</h4>
      <a id="content-cta" href="https://example.com/sandbox">Run this in a sandbox<span class="sr-only"> (opens in a new tab)</span></a>
    </div>
    <div><a id="content-more" href="https://example.com/docs">Learn more about docker sbx</a></div>
    <p id="protected-mixed">Docker Desktop runs Kubernetes workloads reliably.</p>
    <ul id="preserve-list">
      <li id="prose-btn-li">Useful guide explaining permissions <button id="prose-copy-btn" type="button">Copy action</button></li>
      <li id="bound-btn-li"><button id="bound-expand-btn" type="button">Expand item</button> Item title before list<ul id="bound-sub-ul"><li>Sub item text</li></ul></li>
    </ul>
    <p id="inline-btn-p">Click <button id="inline-save-btn" type="button">Save action</button> to apply your changes.</p>
    <p id="only-btn-p"><button id="only-submit-btn" type="button">Submit only</button></p>
    <div id="toast-box">Your settings have been saved. <button id="toast-dismiss-btn" type="button" aria-label="Dismiss"><svg viewBox="0 0 16 16" width="12" height="12"><path d="M2 2l12 12"/></svg></button></div>
    <div id="checkbox-row">Enable dark mode automatically <input id="dark-cb" type="checkbox" /></div>
    <p id="textarea-p">Optional feedback <textarea id="fb-ta">hello</textarea> here.</p>
    <p id="custom-el-p">Copy token <clipboard-copy id="cc-el">tok</clipboard-copy> now.</p>
    <button id="svg-drop-btn" type="button"><svg id="svg-drop-icon" viewBox="0 0 16 16" width="12" height="12"><path d="M2 2h12v12H2z"/></svg> Icon button download</button>
    <button id="svg-wrap-drop-btn" type="button"><span id="svg-wrap-el" class="icon-wrap"><svg id="svg-wrap-icon" viewBox="0 0 16 16" width="12" height="12"><path d="M2 2h12"/></svg></span><span id="svg-wrap-label">Wrapped icon upload</span></button>
    <button id="css-icon-btn" type="button"><i id="fa-aria-icon" aria-hidden="true" style="display:inline-block;width:10px;height:10px;"></i><span id="empty-css-icon" style="display:inline-block;width:10px;height:10px;"></span> CSS icon save</button>
    <article>
      <table>
        <thead><tr><th id="tbl-short-th">Feature</th></tr></thead>
        <tbody><tr><td id="tbl-prose-td">Object-oriented comparison sentence inside main article table.</td></tr></tbody>
      </table>
      <table aria-labelledby="folders-and-files">
        <tbody><tr><td id="tbl-dir-td">Clarify when requests are retried in the repository documentation.</td></tr></tbody>
      </table>
      <div id="hn-comment" class="commtext c00">I have a few qualms with this app:<p id="hn-comment-p2">Second comment paragraph stays visible under replace mode.</p></div>
    </article>
    <table><tr><td class="title"><span id="hn-titleline" class="titleline"><a href="https://example.com/post">Frontier AI arrives in laptop-sized open models</a></span></td></tr></table>
    <script>
      const host = document.getElementById("shadow-host");
      const sr = host.attachShadow({ mode: "open" });
      const sp = document.createElement("p");
      sp.id = "shadow-para";
      sp.style.fontSize = "16px";
      sp.textContent = "Paragraph living inside an open shadow root.";
      sr.appendChild(sp);
    </script>
    <script src="/content.js"></script>
  </body>
</html>
`;

describe.skipIf(skipBrowserTest)(
  "Headless Chrome CDP real-engine verification",
  () => {
    let tempRoot = "";
    let buildDir = "";
    let profileDir = "";
    let client: CdpClient | null = null;
    let chromeProc: ReturnType<typeof Bun.spawn> | null = null;
    let server: ReturnType<typeof Bun.serve> | null = null;
    let baseUrl = "";
    const exceptions: string[] = [];

    beforeAll(async () => {
      if (!chromiumBinary || !existsSync(chromiumBinary)) {
        const label = browserTarget === "edge" ? "Edge" : "Chrome/Chromium";
        const envHint =
          browserTarget === "edge" ? "EDGE_BIN or CHROME_BIN" : "CHROME_BIN";
        throw new Error(
          `${label} binary not found (${String(chromiumBinary)}). Install ${browserTarget === "edge" ? "Microsoft Edge" : "Chrome/Chromium"}, set ${envHint}, or set PI_SKIP_BROWSER_TEST=1 to skip browser CDP tests.`,
        );
      }

      tempRoot = mkdtempSync(path.join(tmpdir(), "pi-cdp-"));
      buildDir = path.join(tempRoot, browserTarget);
      profileDir = path.join(tempRoot, "profile");

      mkdirSync(profileDir, { recursive: true });
      await buildExtension({
        target: browserTarget,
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
          if (pathname === "/options.css") {
            return new Response(
              readFileSync(path.join(buildDir, "options.css")),
              {
                headers: { "Content-Type": "text/css; charset=utf-8" },
              },
            );
          }
          if (
            pathname === "/content.js" ||
            pathname === "/options.js" ||
            pathname === "/background.js"
          ) {
            return new Response(
              readFileSync(path.join(buildDir, pathname.slice(1))),
              {
                headers: {
                  "Content-Type": "text/javascript; charset=utf-8",
                },
              },
            );
          }
          if (pathname === "/dict/en-zh-cn.json") {
            return new Response(
              readFileSync(path.join(buildDir, "dict", "en-zh-cn.json")),
              {
                headers: {
                  "Content-Type": "application/json; charset=utf-8",
                },
              },
            );
          }
          if (/^\/locales\/[a-z-]+\.js$/.test(pathname)) {
            const chunkPath = path.join(buildDir, pathname.slice(1));
            if (!existsSync(chunkPath)) {
              return new Response("Not Found", { status: 404 });
            }
            return new Response(readFileSync(chunkPath), {
              headers: {
                "Content-Type": "text/javascript; charset=utf-8",
              },
            });
          }
          if (pathname === "/bg.html") {
            return new Response(
              `<!doctype html><html><body><script type="module" src="/background.js"></script></body></html>`,
              { headers: { "Content-Type": "text/html; charset=utf-8" } },
            );
          }
          if (pathname === "/mock-openai/v1/audio/speech") {
            if (request.method === "OPTIONS") {
              return new Response(null, { status: 204 });
            }
            return new Response(SILENT_WAV_BYTES, {
              status: 200,
              headers: { "Content-Type": "audio/wav" },
            });
          }
          if (pathname === "/mock-openai/v1/models") {
            return Response.json({
              data: [
                {
                  id: "cdp-live-model-v2",
                  name: "CDP Live Model v2",
                  context_length: 128000,
                },
              ],
            });
          }
          if (pathname === "/mock-openai/v1/chat/completions") {
            if (request.method === "OPTIONS") {
              return new Response(null, { status: 204 });
            }
            return (async () => {
              const body = (await request.json()) as {
                model?: string;
                messages?: Array<{ role?: string; content?: unknown }>;
              };
              const userMsg =
                body.messages?.find((m) => m.role === "user")?.content ?? "";
              const promptText =
                typeof userMsg === "string"
                  ? userMsg
                  : JSON.stringify(body.messages || []);
              let contentText = '[{"id":0,"t":"你好，世界！"}]';
              if (promptText.includes("<selection_text>")) {
                contentText = promptText.includes("ubiquitous")
                  ? JSON.stringify({
                      t: "无处不在的",
                      lang: "en",
                      p: "/juːˈbɪkwɪtəs/",
                      pos: "adj.",
                      parts: "ubique (到处) + -ous",
                      nuance: "多用于正式或科技语境",
                      collocations: ["ubiquitous presence"],
                      example: "Smartphones are ubiquitous.",
                      exampleT: "智能手机无处不在。",
                      related: ["omnipresent"],
                    })
                  : promptText.includes("forsook")
                    ? JSON.stringify({
                        t: "抛弃",
                        lang: "en",
                        pos: "v.",
                        lemma: "forsake",
                        nuance: promptText.includes("<selection_context>")
                          ? "结合上下文指主动舍弃旧习惯。"
                          : "书面语动词过去式。",
                      })
                    : promptText.includes("ship on time")
                      ? JSON.stringify({
                          t: "团队不仅按时交付，还将延迟减半。",
                          lang: "en",
                          structure:
                            "Not only 置于句首引起倒装，强调两项成果。",
                          expressions: [
                            "ship on time — 按时交付",
                            "cut latency in half — 将延迟减半",
                          ],
                        })
                      : JSON.stringify({ t: "苹果", lang: "en" });
              }
              const sse = [
                `data: ${JSON.stringify({
                  id: "chatcmpl-cdp",
                  object: "chat.completion.chunk",
                  created: 1,
                  model: body.model || "cdp-model",
                  choices: [
                    {
                      index: 0,
                      delta: {
                        role: "assistant",
                        content: contentText,
                      },
                      finish_reason: null,
                    },
                  ],
                })}\n\n`,
                `data: ${JSON.stringify({
                  id: "chatcmpl-cdp",
                  object: "chat.completion.chunk",
                  created: 1,
                  model: body.model || "cdp-model",
                  choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
                  usage: {
                    prompt_tokens: 120,
                    completion_tokens: 30,
                    total_tokens: 150,
                  },
                })}\n\n`,
                "data: [DONE]\n\n",
              ].join("");
              return new Response(sse, {
                status: 200,
                headers: {
                  "Content-Type": "text/event-stream; charset=utf-8",
                },
              });
            })();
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

      const chromeArgs = [
        chromiumBinary,
        "--headless=new",
        "--remote-debugging-port=0",
        `--user-data-dir=${profileDir}`,
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-gpu",
        "--disable-extensions",
        ...(process.platform === "linux"
          ? ["--no-sandbox", "--disable-setuid-sandbox"]
          : []),
        "about:blank",
      ];
      baseUrl = `http://127.0.0.1:${server.port}`;

      chromeProc = Bun.spawn(chromeArgs, {
        stdin: "ignore",
        stdout: "ignore",
        stderr: "pipe",
      });

      const { debugPort } = await waitForDevToolsEndpoint(chromeProc);
      const pageWsUrl = await resolvePageWebSocketUrl(debugPort);
      client = await openCdpClient(pageWsUrl);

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
        source: `(${chromeMockBootstrap.toString()})(${JSON.stringify(SILENT_WAV_BASE64)}, ${JSON.stringify(CONTENT_MESSAGES)}, ${JSON.stringify(SELECTION_POPOVER_STYLES)});`,
      });
    }, 60000);

    afterAll(async () => {
      if (client) {
        try {
          client.close();
        } catch {
          // Ignore CDP close failures.
        }
        client = null;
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
        chromeProc = null;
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
        server = null;
      }
      if (tempRoot) {
        try {
          rmSync(tempRoot, { recursive: true, force: true });
        } catch {
          // Ignore cleanup failures.
        }
        tempRoot = "";
      }
    }, 15000);

    test("content.js verifies translation-only display, inline styles, XSS safety, popover drag/study/TTS, and shortcuts", async () => {
      exceptions.length = 0;
      if (!client) throw new Error("CDP client not initialized");
      await client.send("Emulation.setDeviceMetricsOverride", {
        width: 1280,
        height: 1800,
        deviceScaleFactor: 1,
        mobile: false,
      });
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
            document.querySelector("#short-heading .pi-trans-node") &&
            document.querySelector("#para .pi-trans-node") &&
            document.querySelector("#crumb-item .pi-trans-node") &&
            document.querySelector("#toc-item .pi-trans-node") &&
            document.querySelector("#side-link .pi-trans-node") &&
            document.querySelector("#item .pi-trans-node") &&
            document.querySelector("#flex-item .pi-trans-node") &&
            document.querySelector("#tight-lh .pi-trans-node") &&
            document.querySelector("#tbl-short-th .pi-trans-node") &&
            document.querySelector("#tbl-prose-td .pi-trans-node") &&
            document.querySelector("#outside-td .pi-trans-node") &&
            document.querySelector("#wrapped-td .pi-trans-node") &&
            document.querySelector("#wrapped-td-text.cell-text .pi-trans-node") &&
            document.querySelector("#short-label .pi-trans-node") &&
            document.querySelector("#hyphen-label .pi-trans-node") &&
            document.querySelector("#content-cta .pi-trans-node") &&
            document.querySelector("#content-more .pi-trans-node") &&
            document.querySelector("#footer-why-heading .pi-trans-node") &&
            document.querySelector("#footer-overview .pi-trans-node") &&
            document.querySelector("#footer-what .pi-trans-node") &&
            document.querySelector("#footer-item .pi-trans-node") &&
            document.querySelector("#search-button .pi-trans-node") &&
            document.querySelector("#header-brand .pi-trans-node") &&
            document.querySelector("#header-login .pi-trans-node") &&
            document.querySelector("#header-signup .pi-trans-node") &&
            document.querySelector("#header-nav-item .pi-trans-node") &&
            document.querySelector("#header-drop-summary .pi-trans-node") &&
            document.querySelector("#header-discord-item .pi-trans-node") &&
            document.querySelector("#docs-sidebar-area .pi-trans-node") &&
            document.querySelector("#protected-mixed .pi-trans-node") &&
            document.querySelector("#prose-btn-li > .pi-trans-node") &&
            document.querySelector("#prose-copy-btn .pi-trans-node") &&
            document.querySelector("#bound-btn-li > .pi-trans-node") &&
            document.querySelector("#bound-expand-btn .pi-trans-node") &&
            document.querySelector("#inline-btn-p > .pi-trans-node") &&
            document.querySelector("#inline-save-btn .pi-trans-node") &&
            document.querySelector("#only-submit-btn .pi-trans-node") &&
            document.querySelector("#checkbox-row > .pi-trans-node") &&
            document.querySelector("#textarea-p > .pi-trans-node") &&
            document.querySelector("#custom-el-p > .pi-trans-node") &&
            document.querySelector("#svg-drop-btn .pi-trans-node") &&
            document.querySelector("#svg-wrap-drop-btn .pi-trans-node") &&
            document.querySelector("#css-icon-btn .pi-trans-node") &&
            document.querySelector("#action-item button .pi-trans-node") &&
            document.querySelector("#spa-card .pi-trans-node") &&
            document.querySelector("#mutable-para .pi-trans-node") &&
            document.querySelector("#em-para .pi-trans-node") &&
            document.querySelector("#mutable-replace-para .pi-trans-node") &&
            document.querySelector("#em-td-prompt .pi-trans-node") &&
            document.querySelector("#em-cell-link > .pi-trans-node") &&
            document.querySelector("#rich-para .pi-trans-node") &&
            document.querySelector("#rich-code-td .pi-trans-node") &&
            document.getElementById("shadow-host")?.shadowRoot?.querySelector("#shadow-para .pi-trans-node") &&
            document.querySelector("#hn-comment > .pi-trans-node") &&
            document.querySelector("#hn-comment-p2 .pi-trans-node") &&
            document.querySelector("#hn-titleline .pi-trans-node")
          )`,
        8000,
        "translation-only translations",
      );

      const newCoverage = JSON.parse(
        await evaluate(
          client,
          `JSON.stringify({
              wrappedCell: document.querySelector("#wrapped-td .pi-trans-node")?.textContent,
              wrappedSpanKept: document.querySelector("#wrapped-td-text")?.classList.contains("cell-text"),
              shortLabel: document.querySelector("#short-label .pi-trans-node")?.textContent,
              hyphenLabel: document.querySelector("#hyphen-label .pi-trans-node")?.textContent,
              cta: document.querySelector("#content-cta .pi-trans-node")?.textContent,
              ctaHref: document.querySelector("#content-cta")?.getAttribute("href"),
              more: document.querySelector("#content-more .pi-trans-node")?.textContent,
              headerLoginTranslated: Boolean(document.querySelector("#header-login .pi-trans-node") || document.querySelector("#header-login[data-pi-trans-state]")),
              headerLogin: document.querySelector("#header-login .pi-trans-node")?.textContent,
              headerSignup: document.querySelector("#header-signup .pi-trans-node")?.textContent,
              searchButton: document.querySelector("#search-button .pi-trans-node")?.textContent,
              protectedMixed: document.querySelector("#protected-mixed .pi-trans-node")?.textContent,
              footerDesktopTranslated: Boolean(document.querySelector("#footer-desktop .pi-trans-node") || document.querySelector("#footer-desktop[data-pi-trans-state]")),
              footerWhy: document.querySelector("#footer-why-heading .pi-trans-node")?.textContent,
              footerOverview: document.querySelector("#footer-overview .pi-trans-node")?.textContent,
              footerOverviewHref: document.querySelector("#footer-overview")?.getAttribute("href"),
              footerWhat: document.querySelector("#footer-what .pi-trans-node")?.textContent,
              footerWhatHref: document.querySelector("#footer-what")?.getAttribute("href"),
              footerItem: document.querySelector("#footer-item .pi-trans-node")?.textContent,
            })`,
        ),
      );
      expect(newCoverage).toEqual({
        wrappedCell: "嵌套表格单元格译文",
        wrappedSpanKept: true,
        shortLabel: "最后推送",
        hyphenLabel: "多平台",
        cta: "在沙箱中运行",
        ctaHref: "https://example.com/sandbox",
        more: "了解 docker sbx 的更多信息",
        headerLoginTranslated: true,
        headerLogin: "登录",
        headerSignup: "注册",
        searchButton: "搜索 Docker Hub ⌘K",
        protectedMixed: "Docker Desktop 运行 Kubernetes 工作负载。",
        footerDesktopTranslated: false,
        footerWhy: "为什么",
        footerOverview: "概览",
        footerOverviewHref: "https://www.docker.com/why-docker",
        footerWhat: "什么是容器",
        footerWhatHref: "https://www.docker.com/resources/what-container",
        footerItem: "页脚隐私政策",
      });

      const activeState = JSON.parse(
        await evaluate(
          client,
          `JSON.stringify((() => {
              const title = document.getElementById("title");
              const titleTrans = document.querySelector("#title .pi-trans-node");
              const itemTrans = document.querySelector("#item .pi-trans-node");
              const para = document.getElementById("para");
              const link = document.getElementById("inline-link");
              const tightLh = document.getElementById("tight-lh");
              const emPara = document.getElementById("em-para");
              const emParaTrans = document.querySelector("#em-para .pi-trans-node");
              const emTdPrompt = document.getElementById("em-td-prompt");
              const emTdPromptTrans = document.querySelector("#em-td-prompt .pi-trans-node");
              const emTdLink = document.getElementById("em-td-link");
              const emCellLink = document.getElementById("em-cell-link");
              const richStrong = document.querySelector("#rich-para .pi-trans-node strong.hl-bold");
              const richLink = document.querySelector("#rich-para .pi-trans-node a");
              const richCode = document.querySelector("#rich-para .pi-trans-node code.hl-code");
              const richTdCodes = Array.from(document.querySelectorAll("#rich-code-td .pi-trans-node code.hl-code")).map((el) => el.textContent);
              const richTdHasBr = Boolean(document.querySelector("#rich-code-td .pi-trans-node br"));
              const pureCodeHasTrans = Boolean(document.querySelector("#pure-code-td .pi-trans-node"));
              const pureCodeCount = document.querySelectorAll("#pure-code-td code").length;
              const hnComment = document.getElementById("hn-comment");
              const hnTrans = document.querySelector("#hn-comment > .pi-trans-node");
              const hnP2 = document.getElementById("hn-comment-p2");
              const untranslated = document.getElementById("untranslated");
              const shadowPara = document.getElementById("shadow-host")?.shadowRoot?.querySelector("#shadow-para .pi-trans-node");
              const sent = Array.isArray(window.__sentTexts) ? window.__sentTexts.join(" | ") : "";
              const titleStyle = getComputedStyle(titleTrans);
              const itemStyle = getComputedStyle(itemTrans);
              const emParaStyle = getComputedStyle(emPara);
              const emTdStyle = getComputedStyle(emTdPrompt);
              const emCellLinkStyle = getComputedStyle(emCellLink);
              return {
                shortHeadingText: document.querySelector("#short-heading .pi-trans-node")?.textContent || "",
                tightOrigLh: tightLh ? tightLh.style.getPropertyValue("--pi-orig-lh") : "",
                srHasNode: Boolean(document.querySelector("#sr-heading .pi-trans-node")),
                clipHasNode: Boolean(document.querySelector("#clip-heading .pi-trans-node")),
                crumbHasNode: Boolean(document.querySelector("#crumb-item .pi-trans-node")),
                crumbText: document.querySelector("#crumb-item .pi-trans-node")?.textContent || "",
                tocHasNode: Boolean(document.querySelector("#toc-item .pi-trans-node")),
                tocText: document.querySelector("#toc-item .pi-trans-node")?.textContent || "",
                sideHasNode: Boolean(document.querySelector("#side-link .pi-trans-node")),
                sideText: document.querySelector("#side-link .pi-trans-node")?.textContent || "",
                sideLinkHref: document.querySelector("#side-link")?.getAttribute("href") || "",
                headerBrandText: document.querySelector("#header-brand .pi-trans-node")?.textContent || "",
                headerBrandNodeDisplay: document.querySelector("#header-brand .pi-trans-node") ? getComputedStyle(document.querySelector("#header-brand .pi-trans-node")).display : "",
                headerBrandVisibleSvgCount: Array.from(document.querySelectorAll("#header-brand svg.brand-mark")).filter((el) => getComputedStyle(el).display !== "none").length,
                headerNavHasNode: Boolean(document.querySelector("#header-nav-item .pi-trans-node")),
                headerNavText: document.querySelector("#header-nav-item .pi-trans-node")?.textContent || "",
                headerDropSummaryText: document.querySelector("#header-drop-summary .pi-trans-node")?.textContent || "",
                headerDiscordText: document.querySelector("#header-discord-item .pi-trans-node")?.textContent || "",
                headerDiscordHref: document.querySelector("#header-discord-item .pi-trans-node a")?.getAttribute("href") || "",
                headerDiscordSvgCount: document.querySelectorAll("#header-discord-item .pi-trans-node svg.discord-mark").length,
                headerMobileMenuHasNode: Boolean(document.querySelector("#header-mobile-menu-item .pi-trans-node")),
                docsSidebarText: document.querySelector("#docs-sidebar-area .pi-trans-node a")?.textContent || "",
                docsSidebarHref: document.querySelector("#docs-sidebar-area .pi-trans-node a")?.getAttribute("href") || "",
                docsSidebarCount: document.querySelector("#docs-sidebar-area .pi-trans-node .count")?.textContent || "",
                docsSidebarNodeDisplay: document.querySelector("#docs-sidebar-area .pi-trans-node") ? getComputedStyle(document.querySelector("#docs-sidebar-area .pi-trans-node")).display : "",
                docsSidebarCountRightGap: (() => {
                  const area = document.querySelector("#docs-sidebar-area");
                  const count = document.querySelector("#docs-sidebar-area .pi-trans-node .count");
                  return area && count ? Math.round(area.getBoundingClientRect().right - count.getBoundingClientRect().right) : -1;
                })(),
                docsSidebarSummaryHasNode: Boolean(document.querySelector("#docs-sidebar-summary .pi-trans-node")),
                footerHasNode: Boolean(document.querySelector("#footer-item .pi-trans-node")),
                footerNavHasNode: Boolean(document.querySelector("#footer-nav-item .pi-trans-node")),
                footerCookiesHasNode: Boolean(document.querySelector("#footer-cookies .pi-trans-node")),
                footerCookiesText: document.querySelector("#footer-cookies .pi-trans-node")?.textContent,
                prevHasNode: Boolean(document.querySelector("#prev-item .pi-trans-node")),
                actionHasNode: Boolean(document.querySelector("#action-item .pi-trans-node")),
                actionButtonText: document.querySelector("#action-item button .pi-trans-node")?.textContent,
                actionItemState: document.querySelector("#action-item")?.getAttribute("data-pi-trans-state") || "",
                sentIncludesHidden: /Hidden Navigation|Clipped Repository|Previous Chapter|Mobile Menu Item|Browse docs|Footer Navigation/.test(sent),
                sentIncludesExactProtected: Array.isArray(window.__sentTexts) && window.__sentTexts.indexOf("Docker Desktop") !== -1,
                sentIncludesNav: /JavaScript Guide|Installation Guide|Getting Started|Product Features|Footer Privacy Policy|What is a Container/.test(sent),
                sentIncludesButtons: /Sign in|Sign up|Search .*Docker Hub|Cookies Settings|Notifications/.test(sent),
                sentPreservesProtectedTags: sent.indexOf("<c0>Docker Desktop</c0>") !== -1 && sent.indexOf("<c1>Kubernetes</c1>") !== -1,
                tblShortThText: document.querySelector("#tbl-short-th .pi-trans-node")?.textContent || "",
                tblNumThHasNode: Boolean(document.querySelector("#tbl-num-th .pi-trans-node")),
                tblProseTdText: document.querySelector("#tbl-prose-td .pi-trans-node")?.textContent || "",
                outsideTdText: document.querySelector("#outside-td .pi-trans-node")?.textContent || "",
                spaCardText: document.querySelector("#spa-card .pi-trans-node")?.textContent || "",
                shadowParaText: shadowPara ? shadowPara.textContent : "",
                shadowTransDisplay: shadowPara ? getComputedStyle(shadowPara).display : "",
                tblDirTdHasNode: Boolean(document.querySelector("#tbl-dir-td .pi-trans-node")),
                hnTransBeforeP2: Boolean(hnTrans && hnP2 && hnTrans.nextElementSibling === hnP2),
                hnCommentHasNodeAttr: hnComment ? hnComment.hasAttribute("data-pi-trans-has-node") : true,
                hnTransText: hnTrans ? hnTrans.textContent : "",
                hnP2Display: hnP2 ? getComputedStyle(hnP2).display : "",
                hnCommentHasLeadingOrig: hnComment ? hnComment.textContent.includes("qualms with this app") : true,
                hnTitlelineText: document.querySelector("#hn-titleline .pi-trans-node")?.textContent || "",
                codeHasNode: Boolean(document.querySelector("#code-block .pi-trans-node")),
                preHasNode: Boolean(document.querySelector("pre .pi-trans-node")),
                titleComputedFs: getComputedStyle(title).fontSize,
                titleOrigLh: title.style.getPropertyValue("--pi-orig-lh"),
                titleTransFontSize: titleStyle.fontSize,
                titleTransDisplay: titleStyle.display,
                itemTransFontSize: itemStyle.fontSize,
                itemTransDisplay: itemStyle.display,
                emParaFontSize: emParaStyle.fontSize,
                emParaMarginTop: emParaStyle.marginTop,
                emParaTransLh: parseFloat(getComputedStyle(emParaTrans).lineHeight),
                emParaLetterSpacing: getComputedStyle(emParaTrans).letterSpacing,
                emTdPaddingLeft: emTdStyle.paddingLeft,
                emTdPaddingTop: emTdStyle.paddingTop,
                emTdTransLh: parseFloat(getComputedStyle(emTdPromptTrans).lineHeight),
                emTdLetterSpacing: getComputedStyle(emTdPromptTrans).letterSpacing,
                emCellLinkDisplay: emCellLinkStyle.display,
                emCellLinkColor: emCellLinkStyle.color,
                emCellLinkHasTrans: Boolean(document.querySelector("#em-cell-link > .pi-trans-node")),
                emTdLinkText: emTdLink.textContent.trim(),
                richStrongFw: richStrong ? getComputedStyle(richStrong).fontWeight : "",
                richStrongText: richStrong ? richStrong.textContent : "",
                richLinkHref: richLink ? richLink.getAttribute("href") : "",
                richLinkColor: richLink ? getComputedStyle(richLink).color : "",
                richLinkId: richLink ? richLink.id : "missing",
                richLinkDisplay: richLink ? getComputedStyle(richLink).display : "",
                richCodeText: richCode ? richCode.textContent : "",
                richCodeBg: richCode ? getComputedStyle(richCode).backgroundColor : "",
                richTdCodes,
                richTdHasBr,
                pureCodeHasTrans,
                pureCodeCount,
                imgCount: document.querySelectorAll("img").length,
                xssUndefined: typeof window.__xss === "undefined",
                paraText: para.textContent.trim(),
                paraContainsLink: para.contains(link),
                linkDisplay: getComputedStyle(link).display,
                untranslatedHasNode: Boolean(document.querySelector("#untranslated .pi-trans-node")),
                untranslatedFontSize: getComputedStyle(untranslated).fontSize,
                untranslatedHasAttr: untranslated.hasAttribute("data-pi-trans-has-node"),
                removeChildCalls: window.__removeChildCalls,
              };
            })())`,
        ),
      );
      expect(activeState.shortHeadingText).toBe("安装配置");
      expect(activeState.tightOrigLh).toBe("49.7px");
      expect(activeState.srHasNode).toBe(false);
      expect(activeState.clipHasNode).toBe(false);
      expect(activeState.crumbHasNode).toBe(true);
      expect(activeState.crumbText).toBe("JavaScript 指南");
      expect(activeState.tocHasNode).toBe(true);
      expect(activeState.tocText).toBe("安装指南");
      expect(activeState.sideHasNode).toBe(true);
      expect(activeState.sideText).toBe("快速开始");
      expect(activeState.sideLinkHref).toBe("#guide");
      expect(activeState.headerBrandText).toBe("Talos 引擎");
      expect(activeState.headerBrandNodeDisplay).toBe("contents");
      expect(activeState.headerBrandVisibleSvgCount).toBe(1);
      expect(activeState.headerNavHasNode).toBe(true);
      expect(activeState.headerNavText).toBe("产品特性");
      expect(activeState.headerDropSummaryText).toBe("产品");
      expect(activeState.headerDiscordText).toBe("社区");
      expect(activeState.headerDiscordHref).toBe("#discord");
      expect(activeState.headerDiscordSvgCount).toBe(1);
      expect(activeState.headerMobileMenuHasNode).toBe(false);
      expect(activeState.docsSidebarText).toBe("指南");
      expect(activeState.docsSidebarHref).toBe("#guides");
      expect(activeState.docsSidebarCount).toBe("39");
      expect(activeState.docsSidebarNodeDisplay).toBe("contents");
      expect(activeState.docsSidebarCountRightGap).toBe(0);
      expect(activeState.docsSidebarSummaryHasNode).toBe(false);
      expect(activeState.footerHasNode).toBe(true);
      expect(activeState.footerNavHasNode).toBe(false);
      expect(activeState.footerCookiesHasNode).toBe(true);
      expect(activeState.footerCookiesText).toBe("Cookie 设置");
      expect(activeState.prevHasNode).toBe(false);
      expect(activeState.actionHasNode).toBe(true);
      expect(activeState.actionButtonText).toBe("通知");
      expect(activeState.actionItemState).toBe("");
      expect(activeState.sentIncludesHidden).toBe(false);
      expect(activeState.sentIncludesExactProtected).toBe(false);
      expect(activeState.sentIncludesNav).toBe(true);
      expect(activeState.sentIncludesButtons).toBe(true);
      expect(activeState.sentPreservesProtectedTags).toBe(true);
      expect(activeState.tblShortThText).toBe("功能特性");
      expect(activeState.tblNumThHasNode).toBe(false);
      expect(activeState.tblProseTdText).toBe("表格正文单元格译文");
      expect(activeState.outsideTdText).toBe("正文外表格译文");
      expect(activeState.spaCardText).toBe("SPA 叶子 div 译文");
      expect(activeState.shadowParaText).toBe("Shadow DOM 段落译文");
      expect(activeState.shadowTransDisplay).toBe("inline");
      expect(activeState.tblDirTdHasNode).toBe(false);
      expect(activeState.hnTransBeforeP2).toBe(true);
      expect(activeState.hnCommentHasNodeAttr).toBe(false);
      expect(activeState.hnTransText).toBe("评论首段裸文本译文");
      expect(activeState.hnP2Display).not.toBe("none");
      expect(activeState.hnCommentHasLeadingOrig).toBe(false);
      expect(activeState.hnTitlelineText).toBe("HN 首页标题译文");
      expect(activeState.codeHasNode).toBe(false);
      expect(activeState.preHasNode).toBe(false);
      expect(activeState.titleComputedFs).toBe("32px");
      expect(activeState.titleOrigLh).toBe("45.44px");
      expect(activeState.titleTransFontSize).toBe("32px");
      expect(activeState.titleTransDisplay).toBe("inline");
      expect(activeState.itemTransFontSize).toBe("18px");
      expect(activeState.itemTransDisplay).toBe("inline");
      expect(activeState.emParaFontSize).toBe("16px");
      expect(activeState.emParaMarginTop).toBe("16px");
      expect(activeState.emParaTransLh).toBeGreaterThanOrEqual(24);
      expect(activeState.emParaLetterSpacing).toBe("normal");
      expect(activeState.emTdPaddingLeft).toBe("10.5px");
      expect(activeState.emTdPaddingTop).toBe("7px");
      expect(activeState.emTdTransLh).toBeGreaterThanOrEqual(21);
      expect(activeState.emTdLetterSpacing).toBe("normal");
      expect(activeState.emCellLinkDisplay).not.toBe("none");
      expect(activeState.emCellLinkColor).toBe("rgb(9, 105, 218)");
      expect(activeState.emCellLinkHasTrans).toBe(true);
      expect(activeState.emTdLinkText).toBe("散落的鹅卵石");
      expect(activeState.richStrongFw).toBe("700");
      expect(activeState.richStrongText).toBe("提示词");
      expect(activeState.richLinkHref).toBe("https://example.com/mcp");
      expect(activeState.richLinkColor).toBe("rgb(9, 105, 218)");
      expect(activeState.richLinkId).toBe("");
      expect(activeState.richLinkDisplay).not.toBe("none");
      expect(activeState.richCodeText).toBe("pebbles");
      expect(activeState.richCodeBg).toBe("rgb(241, 245, 249)");
      expect(activeState.richTdCodes).toEqual(["GEO-pebble", "GEO-pebble.001"]);
      expect(activeState.richTdHasBr).toBe(true);
      expect(activeState.pureCodeHasTrans).toBe(false);
      expect(activeState.pureCodeCount).toBe(2);
      expect(activeState.imgCount).toBe(0);
      expect(activeState.xssUndefined).toBe(true);
      expect(activeState.paraText).toContain("译文内容");
      expect(activeState.paraText).not.toContain("Read the");
      expect(activeState.paraContainsLink).toBe(true);
      expect(activeState.linkDisplay).toBe("none");
      expect(activeState.untranslatedHasNode).toBe(false);
      expect(activeState.untranslatedFontSize).toBe("16px");
      expect(activeState.untranslatedHasAttr).toBe(false);
      expect(activeState.removeChildCalls).toBe(0);

      // Verify interactive buttons, controls, custom elements, icons, and dynamic injections never disappear.
      await evaluate(
        client,
        `(() => {
          const host = document.getElementById("title");
          const dynBtn = document.createElement("button");
          dynBtn.id = "dyn-icon-btn";
          dynBtn.type = "button";
          dynBtn.setAttribute("aria-label", "Dynamic");
          dynBtn.style.cssText = "display:inline-block;width:12px;height:12px;";
          host.appendChild(dynBtn);
          return true;
        })()`,
      );
      const preservedState = JSON.parse(
        await evaluate(
          client,
          `JSON.stringify({
            proseCopyDisplay: getComputedStyle(document.getElementById("prose-copy-btn")).display,
            proseCopyText: document.querySelector("#prose-copy-btn .pi-trans-node")?.textContent,
            boundExpandDisplay: getComputedStyle(document.getElementById("bound-expand-btn")).display,
            boundSubDisplay: getComputedStyle(document.getElementById("bound-sub-ul")).display,
            inlineSaveDisplay: getComputedStyle(document.getElementById("inline-save-btn")).display,
            inlineSaveText: document.querySelector("#inline-save-btn .pi-trans-node")?.textContent,
            onlySubmitDisplay: getComputedStyle(document.getElementById("only-submit-btn")).display,
            onlyBtnPHasNode: document.getElementById("only-btn-p").hasAttribute("data-pi-trans-has-node"),
            toastDismissDisplay: getComputedStyle(document.getElementById("toast-dismiss-btn")).display,
            checkboxDisplay: getComputedStyle(document.getElementById("dark-cb")).display,
            textareaDisplay: getComputedStyle(document.getElementById("fb-ta")).display,
            customElDisplay: getComputedStyle(document.getElementById("cc-el")).display,
            svgDropIconDisplay: getComputedStyle(document.getElementById("svg-drop-icon")).display,
            svgWrapElDisplay: getComputedStyle(document.getElementById("svg-wrap-el")).display,
            svgWrapIconDisplay: getComputedStyle(document.getElementById("svg-wrap-icon")).display,
            faAriaIconDisplay: getComputedStyle(document.getElementById("fa-aria-icon")).display,
            emptyCssIconDisplay: getComputedStyle(document.getElementById("empty-css-icon")).display,
            dynBtnDisplay: getComputedStyle(document.getElementById("dyn-icon-btn")).display,
            inlineBtnPText: document.getElementById("inline-btn-p").textContent,
          })`,
        ),
      );
      expect(preservedState).toEqual({
        proseCopyDisplay: "inline-block",
        proseCopyText: "复制操作",
        boundExpandDisplay: "inline-block",
        boundSubDisplay: "block",
        inlineSaveDisplay: "inline-block",
        inlineSaveText: "保存操作",
        onlySubmitDisplay: "inline-block",
        onlyBtnPHasNode: false,
        toastDismissDisplay: "inline-block",
        checkboxDisplay: "inline-block",
        textareaDisplay: "inline-block",
        customElDisplay: "inline",
        svgDropIconDisplay: "inline",
        svgWrapElDisplay: "inline",
        svgWrapIconDisplay: "inline",
        faAriaIconDisplay: "inline-block",
        emptyCssIconDisplay: "inline-block",
        dynBtnDisplay: "inline-block",
        inlineBtnPText: "点击 保存操作 以应用更改。",
      });

      // Verify in-place DOM text mutation triggers re-translation and re-stashes cleanly.
      await evaluate(
        client,
        `document.getElementById("mutable-para").firstChild.nodeValue = "Updated mutable paragraph text.";`,
      );
      await waitForValue(
        client,
        `document.querySelector("#mutable-para .pi-trans-node")?.textContent === "已更新的可变段落译文"`,
        5000,
        "in-place mutable paragraph re-translation",
      );

      await evaluate(
        client,
        `document.getElementById("mutable-replace-para").firstChild.nodeValue = "Updated replace-mode mutable text.";`,
      );
      await waitForValue(
        client,
        `document.querySelector("#mutable-replace-para .pi-trans-node")?.textContent === "替换模式更新后文本"`,
        5000,
        "in-place mutable replace-mode re-translation",
      );
      const mutableReplaceText = await evaluate(
        client,
        `document.getElementById("mutable-replace-para").textContent.trim()`,
      );
      expect(mutableReplaceText).toBe("替换模式更新后文本");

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
              const shadowTrans = document.getElementById("shadow-host")?.shadowRoot?.querySelector("#shadow-para .pi-trans-node");
              const para = document.getElementById("para");
              const link = document.getElementById("inline-link");
              return {
                titleTransDisplay: getComputedStyle(titleTrans).display,
                shadowTransDisplay: shadowTrans ? getComputedStyle(shadowTrans).display : "",
                paraFontSize: getComputedStyle(para).fontSize,
                paraText: para.textContent,
                emTdPromptText: document.getElementById("em-td-prompt").textContent,
                emCellLinkText: document.getElementById("em-cell-link").textContent,
                richParaText: document.getElementById("rich-para").textContent,
                richLinkDisplay: getComputedStyle(document.getElementById("rich-link")).display,
                hnCommentText: document.getElementById("hn-comment").textContent,
                inlineBtnPRestored: document.getElementById("inline-btn-p").innerText.replace(/\\s+/g, " ").trim(),
                inlineBtnPHiddenCount: Array.from(document.querySelectorAll("#inline-btn-p .pi-trans-node")).filter((el) => getComputedStyle(el).display === "none").length,
                inlineBtnPTotalCount: document.querySelectorAll("#inline-btn-p .pi-trans-node").length,
                inlineSaveVisible: getComputedStyle(document.getElementById("inline-save-btn")).display !== "none",
                linkDisplay: getComputedStyle(link).display,
              };
            })())`,
        ),
      );
      expect(hiddenState.titleTransDisplay).toBe("none");
      expect(hiddenState.shadowTransDisplay).toBe("none");
      expect(hiddenState.paraFontSize).toBe("16px");
      expect(hiddenState.paraText).toContain("Read the");
      expect(hiddenState.emTdPromptText).toContain(
        "Prompt text inside an em-padded",
      );
      expect(hiddenState.emCellLinkText).toContain("Scattered Pebbles");
      expect(hiddenState.richParaText).toContain("paste the full");
      expect(hiddenState.richLinkDisplay).not.toBe("none");
      expect(hiddenState.hnCommentText).toContain("qualms with this app");
      expect(hiddenState.inlineBtnPRestored).toBe(
        "Click Save action to apply your changes.",
      );
      expect(hiddenState.inlineBtnPHiddenCount).toBe(
        hiddenState.inlineBtnPTotalCount,
      );
      expect(hiddenState.inlineBtnPTotalCount).toBe(3);
      expect(hiddenState.inlineSaveVisible).toBe(true);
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

      // Verify selection context-menu translation popover renders while page is hidden, stays XSS-safe, and closes on Escape.
      await evaluate(
        client,
        `window.__failTranslations = false; window.__triggerMessage({ type: "TOGGLE_TRANSLATE" });`,
      );
      await evaluate(
        client,
        `window.__triggerMessage({ type: "TOGGLE_TRANSLATE" });`,
      );
      await waitForValue(
        client,
        `Boolean(document.querySelector(".pi-trans-selection-popover") === null && document.documentElement.classList.contains("pi-trans-hidden"))`,
        3000,
        "page hidden before selection test",
      );
      await evaluate(
        client,
        `window.__triggerMessage({ type: "TRANSLATE_SELECTION", selectionText: "official guide" })`,
      );
      await waitForValue(
        client,
        `Boolean(document.querySelector(".pi-trans-selection-popover .pi-s-body")?.textContent.includes("译文内容"))`,
        5000,
        "selection translation popover ready",
      );
      const selState = JSON.parse(
        await evaluate(
          client,
          `JSON.stringify((() => {
              const pop = document.querySelector(".pi-trans-selection-popover");
              const head = pop?.querySelector(".pi-s-head");
              const body = pop?.querySelector(".pi-s-body");
              const pr = pop?.getBoundingClientRect();
              const hr = head?.getBoundingClientRect();
              const br = body?.getBoundingClientRect();
              return {
                display: pop ? getComputedStyle(pop).display : "",
                headCursor: head ? getComputedStyle(head).cursor : "",
                text: pop ? pop.textContent : "",
                imgCount: pop ? pop.querySelectorAll("img").length : -1,
                xssUndefined: typeof window.__xss === "undefined",
                vw: window.innerWidth,
                vh: window.innerHeight,
                popRect: pr ? { left: pr.left, top: pr.top, right: pr.right, bottom: pr.bottom } : null,
                headCenter: hr ? { x: hr.left + hr.width / 2, y: hr.top + hr.height / 2 } : null,
                bodyCenter: br ? { x: br.left + br.width / 2, y: br.top + br.height / 2 } : null,
              };
            })())`,
        ),
      );
      expect(selState.display).not.toBe("none");
      expect(selState.headCursor).toBe("grab");
      expect(selState.text).toContain("译文内容");
      expect(selState.imgCount).toBe(0);
      expect(selState.xssUndefined).toBe(true);

      const mouseDrag = async (
        sx: number,
        sy: number,
        ex: number,
        ey: number,
      ) => {
        await client.send("Input.dispatchMouseEvent", {
          type: "mousePressed",
          x: sx,
          y: sy,
          button: "left",
          clickCount: 1,
        });
        await client.send("Input.dispatchMouseEvent", {
          type: "mouseMoved",
          x: ex,
          y: ey,
          button: "left",
          buttons: 1,
        });
        await client.send("Input.dispatchMouseEvent", {
          type: "mouseReleased",
          x: ex,
          y: ey,
          button: "left",
          clickCount: 1,
        });
        return JSON.parse(
          await evaluate(
            client,
            `JSON.stringify((() => {
                const pop = document.querySelector(".pi-trans-selection-popover");
                const head = pop?.querySelector(".pi-s-head");
                const pr = pop?.getBoundingClientRect();
                const hr = head?.getBoundingClientRect();
                return {
                  stillOpen: Boolean(pop),
                  isDragging: Boolean(pop?.classList.contains("is-dragging")),
                  rightProp: pop?.style.getPropertyValue("right") || "",
                  rect: pr ? { left: pr.left, top: pr.top, right: pr.right, bottom: pr.bottom } : null,
                  headCenter: hr ? { x: hr.left + hr.width / 2, y: hr.top + hr.height / 2 } : null,
                };
              })())`,
          ),
        );
      };

      // Drag header inward by (-140, +90).
      const moved = await mouseDrag(
        selState.headCenter.x,
        selState.headCenter.y,
        selState.headCenter.x - 140,
        selState.headCenter.y + 90,
      );
      expect(moved.stillOpen).toBe(true);
      expect(moved.isDragging).toBe(false);
      expect(moved.rightProp).toBe("");
      expect(
        Math.abs(moved.rect.left - (selState.popRect.left - 140)),
      ).toBeLessThanOrEqual(2);
      expect(
        Math.abs(moved.rect.top - (selState.popRect.top + 90)),
      ).toBeLessThanOrEqual(2);

      // Drag past top-left viewport edge -> clamped within 8px.
      const clampedTL = await mouseDrag(
        moved.headCenter.x,
        moved.headCenter.y,
        -200,
        -200,
      );
      expect(clampedTL.rect.left).toBeGreaterThanOrEqual(8);
      expect(clampedTL.rect.top).toBeGreaterThanOrEqual(8);

      // Drag past bottom-right viewport edge -> clamped within 8px.
      const clampedBR = await mouseDrag(
        clampedTL.headCenter.x,
        clampedTL.headCenter.y,
        selState.vw + 300,
        selState.vh + 300,
      );
      expect(clampedBR.rect.right).toBeLessThanOrEqual(selState.vw - 8);
      expect(clampedBR.rect.bottom).toBeLessThanOrEqual(selState.vh - 8);

      // Drag starting inside .pi-s-body must NOT move the popover.
      const bodyCenter = JSON.parse(
        await evaluate(
          client,
          `JSON.stringify((() => {
              const br = document.querySelector(".pi-trans-selection-popover .pi-s-body").getBoundingClientRect();
              return { x: br.left + br.width / 2, y: br.top + br.height / 2 };
            })())`,
        ),
      );
      const afterBodyDrag = await mouseDrag(
        bodyCenter.x,
        bodyCenter.y,
        bodyCenter.x - 80,
        bodyCenter.y - 60,
      );
      expect(afterBodyDrag.rect.left).toBe(clampedBR.rect.left);
      expect(afterBodyDrag.rect.top).toBe(clampedBR.rect.top);

      // Clicking outside the popover must keep it open; clicking Close removes it.
      await client.send("Input.dispatchMouseEvent", {
        type: "mousePressed",
        x: 12,
        y: 12,
        button: "left",
        clickCount: 1,
      });
      await client.send("Input.dispatchMouseEvent", {
        type: "mouseReleased",
        x: 12,
        y: 12,
        button: "left",
        clickCount: 1,
      });
      const dismissState = JSON.parse(
        await evaluate(
          client,
          `JSON.stringify((() => {
              const openAfterOutsideClick = Boolean(document.querySelector(".pi-trans-selection-popover"));
              const closeBtn = document.querySelector(".pi-trans-selection-popover .pi-s-close");
              closeBtn?.click();
              const closedAfterBtn = document.querySelector(".pi-trans-selection-popover") === null;
              return { openAfterOutsideClick, closedAfterBtn };
            })())`,
        ),
      );
      expect(dismissState).toEqual({
        openAfterOutsideClick: true,
        closedAfterBtn: true,
      });

      // Verify Study Mode selection popover shows optional study notes safely and stays minimal for simple words.
      await evaluate(
        client,
        `chrome.storage.local.set({ selectionMode: "study" }).then(() => window.__triggerMessage({ type: "TRANSLATE_SELECTION", selectionText: "ubiquitous" }))`,
      );
      await waitForValue(
        client,
        `Boolean(document.querySelector(".pi-trans-selection-popover .pi-s-study"))`,
        5000,
        "study popover ready",
      );
      const studyPopState = JSON.parse(
        await evaluate(
          client,
          `JSON.stringify((() => {
              const pop = document.querySelector(".pi-trans-selection-popover");
              return {
                term: pop?.querySelector(".pi-s-term")?.textContent || "",
                phon: pop?.querySelector(".pi-s-phon")?.textContent || "",
                pos: pop?.querySelector(".pi-s-pos")?.textContent || "",
                body: pop?.querySelector(".pi-s-body")?.textContent || "",
                studyText: pop?.querySelector(".pi-s-study")?.textContent || "",
                imgCount: pop ? pop.querySelectorAll("img").length : -1,
                xssUndefined: typeof window.__xss === "undefined",
              };
            })())`,
        ),
      );
      expect(studyPopState.term).toBe("ubiquitous");
      expect(studyPopState.phon).toBe("/juːˈbɪkwɪtəs/");
      expect(studyPopState.pos).toBe("adj.");
      expect(studyPopState.body).toBe("无处不在的");
      expect(studyPopState.studyText).toContain("<img src=x");
      expect(studyPopState.imgCount).toBe(0);
      expect(studyPopState.xssUndefined).toBe(true);

      // Study popover exposes a corner resize grip, persists size, and supports follow-up Q&A.
      const studyExtrasState = JSON.parse(
        await evaluate(
          client,
          `(async () => JSON.stringify(await (async () => {
              const pop = document.querySelector(".pi-trans-selection-popover");
              const rz = pop?.querySelector(".pi-rz");
              const handle = pop?.querySelector(".pi-rz>.se");
              const zoneInfo = {};
              for (const d of ["n", "s", "e", "w", "nw", "ne", "sw", "se"]) {
                const z = pop?.querySelector(".pi-rz>." + d);
                const zr = z?.getBoundingClientRect();
                const zs = z ? getComputedStyle(z) : null;
                zoneInfo[d] = { w: Math.round(zr?.width || 0), h: Math.round(zr?.height || 0), pe: zs?.pointerEvents || "", cursor: zs?.cursor || "" };
              }
              const rzStyle = rz ? getComputedStyle(rz) : null;
              const resizeZonesReady = Boolean(rz && rzStyle?.pointerEvents === "none" && !pop?.querySelector(".pi-s-resize") && ["n", "s", "e", "w", "nw", "ne", "sw", "se"].every((d) => zoneInfo[d].w > 0 && zoneInfo[d].h > 0 && zoneInfo[d].pe === "auto" && zoneInfo[d].cursor === (d === "n" || d === "s" ? "ns-resize" : d === "e" || d === "w" ? "ew-resize" : d === "nw" || d === "se" ? "nwse-resize" : "nesw-resize")));
              const before = pop?.getBoundingClientRect();
              const hr = handle?.getBoundingClientRect();
              const base = { bubbles: true, button: 0, isPrimary: true, pointerId: 41, clientX: (hr?.left || 0) + 4, clientY: (hr?.top || 0) + 4 };
              handle?.dispatchEvent(new PointerEvent("pointerdown", base));
              document.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, isPrimary: true, pointerId: 41, clientX: base.clientX + 70, clientY: base.clientY + 50 }));
              document.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, isPrimary: true, pointerId: 41 }));
              await new Promise((r) => setTimeout(r, 40));
              const after = pop?.getBoundingClientRect();
              const stored = await chrome.storage.local.get({ selectionPopupWidth: 0, selectionPopupHeight: 0, selectionChatWidth: 0 });
              const cardPane = pop?.querySelector(".pi-s-card-pane");
              const chatPane = pop?.querySelector(".pi-s-chat-pane");
              const cardAnim = cardPane ? getComputedStyle(cardPane).animationName : "";
              const hasFollowUp = Boolean(pop?.querySelector(".pi-s-followup-controls"));
              const footerLineRemoved = getComputedStyle(pop?.querySelector(".pi-s-actions")).borderTopWidth === "0px";
              const chatHeadBox = chatPane ? getComputedStyle(chatPane.querySelector(".pi-s-chat-head")) : null;
              const chatHeadLineInset = chatHeadBox?.marginLeft === "16px" && chatHeadBox?.marginRight === "12px";
              const chatComposerPill = chatPane ? getComputedStyle(chatPane.querySelector(".pi-s-followup-form")).borderRadius === "999px" && getComputedStyle(chatPane.querySelector(".pi-s-followup-controls")).borderTopWidth === "0px" : false;
              const quickCount = pop?.querySelectorAll(".pi-s-followup-quick-btn").length || 0;
              const cardQuickCount = cardPane?.querySelectorAll(".pi-s-followup-quick-btn").length || 0;
              const quickLabelsAbsent = !(pop?.textContent || "").includes("再举个例子") && !(pop?.textContent || "").includes("解释更详细") && !(pop?.textContent || "").includes("换个说法");
              const chatStartsClosed = !pop?.classList.contains("has-chat") && Boolean(chatPane?.hidden);
              const headerClose = Boolean(pop?.querySelector(".pi-s-head .pi-s-close"));
              const footerClose = Boolean(pop?.querySelector(".pi-s-actions .pi-s-close"));
              const exampleBlocks = pop?.querySelectorAll(".pi-s-example").length || 0;
              const chipCount = pop?.querySelectorAll(".pi-s-chip").length || 0;
              const handleVisibleBeforeChat = Boolean(rz) && !rz.hidden;
              const closedPopRect = pop?.getBoundingClientRect();
              const closedCardRect = cardPane?.getBoundingClientRect();
              const closedPopStyle = pop ? getComputedStyle(pop) : null;
              const closedCardStyle = cardPane ? getComputedStyle(cardPane) : null;
              const singleLayerCard = Boolean(closedPopStyle && closedCardStyle && closedPopRect && closedCardRect && closedPopStyle.backgroundColor === "rgba(0, 0, 0, 0)" && closedCardStyle.backgroundColor === "rgb(255, 255, 255)" && Math.abs(closedCardRect.left - closedPopRect.left) <= 1 && Math.abs(closedCardRect.right - closedPopRect.right) <= 1 && Math.abs(closedCardRect.top - closedPopRect.top) <= 1 && Math.abs(closedCardRect.bottom - closedPopRect.bottom) <= 1 && parseFloat(closedCardStyle.borderTopLeftRadius) >= 10 && closedCardStyle.boxShadow !== "none");
              window.__lastFollowUpRequest = null;
              pop?.querySelector(".pi-s-followup-toggle")?.click();
              await new Promise((r) => setTimeout(r, 20));
              const chatOpenAfterToggle = Boolean(pop?.classList.contains("has-chat")) && chatPane?.hidden === false;
              const chatAnim = chatPane ? getComputedStyle(chatPane).animationName : "";
              const chatHeadAnim = chatPane?.querySelector(".pi-s-chat-head")
                ? getComputedStyle(chatPane.querySelector(".pi-s-chat-head")).animationName
                : "";
              const input = pop?.querySelector(".pi-s-followup-input");
              input.value = "再举个例子";
              input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
              let deadline = Date.now() + 4000;
              while (Date.now() < deadline) {
                if (pop?.querySelector(".pi-s-followup-a")?.textContent?.includes("补充说明：再举个例子")) break;
                await new Promise((r) => setTimeout(r, 25));
              }
              const firstAnswer = pop?.querySelector(".pi-s-followup-a")?.textContent || "";
              const firstStrong = pop?.querySelector(".pi-s-followup-a strong")?.textContent || "";
              const firstListCount = pop?.querySelectorAll(".pi-s-followup-a li").length || 0;
              const firstCodeCount = pop?.querySelectorAll(".pi-s-followup-a code").length || 0;
              const traceTitle = pop?.querySelector(".pi-s-search-title")?.textContent || "";
              const traceStepCount = pop?.querySelectorAll(".pi-s-search-step").length || 0;
              const traceOpen = Boolean(pop?.querySelector(".pi-s-search")?.hasAttribute("open"));
              const traceQuery = pop?.querySelector(".pi-s-search-q")?.textContent || "";
              const traceCount = pop?.querySelector(".pi-s-search-n")?.textContent || "";
              const sourcesDetails = pop?.querySelector(".pi-s-sources");
              const sourcesTag = sourcesDetails?.tagName || "";
              const sourcesCollapsed = Boolean(sourcesDetails && !sourcesDetails.hasAttribute("open"));
              const sourcesSummary = pop?.querySelector(".pi-s-sources summary")?.textContent || "";
              sourcesDetails?.querySelector("summary")?.click();
              await new Promise((r) => setTimeout(r, 20));
              const sourcesExpanded = Boolean(sourcesDetails?.hasAttribute("open"));
              const sourceStepsAnim = sourcesDetails?.querySelector(".pi-s-search-steps")
                ? getComputedStyle(sourcesDetails.querySelector(".pi-s-search-steps")).animationName
                : "";
              const sourceCard = pop?.querySelector(".pi-s-source");
              const sourceTransition = sourceCard ? getComputedStyle(sourceCard).transitionDuration : "";
              const formTransition = pop?.querySelector(".pi-s-followup-form")
                ? getComputedStyle(pop.querySelector(".pi-s-followup-form")).transitionDuration
                : "";
              const roundAnim = pop?.querySelector(".pi-s-followup-round:last-child")
                ? getComputedStyle(pop.querySelector(".pi-s-followup-round:last-child")).animationName
                : "";
              const sourceHref = sourceCard?.getAttribute("href") || "";
              const sourceTarget = sourceCard?.getAttribute("target") || "";
              const sourceRel = sourceCard?.getAttribute("rel") || "";
              const sourceHost = sourceCard?.querySelector(".pi-s-source-host")?.textContent || "";
              const sourceTitle = sourceCard?.querySelector(".pi-s-source-title")?.textContent || "";
              const sourceSnippet = sourceCard?.querySelector(".pi-s-source-snippet")?.textContent || "";
              const sourceImgCount = pop?.querySelectorAll(".pi-s-source img").length || 0;
              const cardRect = cardPane?.getBoundingClientRect();
              const chatRect = chatPane?.getBoundingClientRect();
              const sideBySide = Boolean(cardRect && chatRect && cardRect.width > 100 && chatRect.width > 100 && chatRect.left >= cardRect.right - 2);
              const splitPopStyle = pop ? getComputedStyle(pop) : null;
              const splitCardStyle = cardPane ? getComputedStyle(cardPane) : null;
              const splitChatStyle = chatPane ? getComputedStyle(chatPane) : null;
              const splitCardGap = Math.round((chatRect?.left || 0) - (cardRect?.right || 0));
              const splitShellClear = Boolean(splitPopStyle && splitPopStyle.backgroundColor === "rgba(0, 0, 0, 0)" && splitPopStyle.paddingLeft === "0px");
              const splitCardsStyled = Boolean(splitCardStyle && splitChatStyle && splitCardStyle.backgroundColor === "rgb(255, 255, 255)" && splitChatStyle.backgroundColor === "rgb(255, 255, 255)" && parseFloat(splitCardStyle.borderTopLeftRadius) >= 10 && parseFloat(splitChatStyle.borderTopLeftRadius) >= 10 && splitCardStyle.boxShadow !== "none" && splitChatStyle.boxShadow !== "none");
              const chatHasQuick = Boolean(chatPane?.querySelector(".pi-s-followup-quick-btn"));
              const handleVisibleWithChat = Boolean(rz) && !rz.hidden;
              const chatPopRect = pop?.getBoundingClientRect();
              const chatMinHeightOk = Boolean(chatPopRect && chatPopRect.height >= Math.round(window.innerHeight * 0.6) - 2);
              const chatWidthBefore = Math.round(chatRect?.width || 0);
              const cardWidthBeforeChatResize = Math.round(cardRect?.width || 0);
              const handleRectWithChat = handle?.getBoundingClientRect();
              const resizeBase = { bubbles: true, button: 0, isPrimary: true, pointerId: 43, clientX: (handleRectWithChat?.left || 0) + 4, clientY: (handleRectWithChat?.top || 0) + 4 };
              handle?.dispatchEvent(new PointerEvent("pointerdown", resizeBase));
              document.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, isPrimary: true, pointerId: 43, clientX: resizeBase.clientX - 35, clientY: resizeBase.clientY }));
              document.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, isPrimary: true, pointerId: 43, clientX: resizeBase.clientX - 70, clientY: resizeBase.clientY }));
              document.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, isPrimary: true, pointerId: 43 }));
              await new Promise((r) => setTimeout(r, 40));
              const chatWidthAfter = Math.round(chatPane?.getBoundingClientRect().width || 0);
              const cardWidthAfterChatResize = Math.round(cardPane?.getBoundingClientRect().width || 0);
              const storedAfterChat = await chrome.storage.local.get({ selectionPopupWidth: 0, selectionPopupHeight: 0, selectionChatWidth: 0 });
              const storedWAfterChatResize = storedAfterChat.selectionPopupWidth;
              const storedHAfterChatResize = storedAfterChat.selectionPopupHeight;
              const storedChatAfterResize = storedAfterChat.selectionChatWidth;
              input.value = "自定义问题";
              input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
              deadline = Date.now() + 4000;
              while (Date.now() < deadline) {
                if (pop?.querySelector(".pi-s-followup-thread")?.textContent?.includes("补充说明：自定义问题")) break;
                await new Promise((r) => setTimeout(r, 25));
              }
              const widthWithChat = Math.round(pop?.getBoundingClientRect().width || 0);
              pop?.querySelector(".pi-s-chat-collapse")?.click();
              await new Promise((r) => setTimeout(r, 20));
              const widthAfterCollapse = Math.round(pop?.getBoundingClientRect().width || 0);
              const heightAfterCollapse = Math.round(pop?.getBoundingClientRect().height || 0);
              const chatClosed = !pop?.classList.contains("has-chat") && Boolean(chatPane?.hidden);
              const threadPreserved = (pop?.querySelector(".pi-s-followup-thread")?.textContent || "").includes("补充说明：自定义问题");
              const handleRestored = Boolean(rz) && !rz.hidden;
              pop?.querySelector(".pi-s-followup-toggle")?.click();
              await new Promise((r) => setTimeout(r, 20));
              const chatReopened = Boolean(pop?.classList.contains("has-chat")) && chatPane?.hidden === false;
              const inputFocused = document.activeElement === input;
              const westBefore = pop?.getBoundingClientRect();
              const westZone = pop?.querySelector(".pi-rz>.w");
              const wzr = westZone?.getBoundingClientRect();
              const westBase = { bubbles: true, button: 0, isPrimary: true, pointerId: 48, clientX: (wzr?.left || 0) + 4, clientY: (wzr?.top || 0) + 20 };
              westZone?.dispatchEvent(new PointerEvent("pointerdown", westBase));
              document.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, isPrimary: true, pointerId: 48, clientX: westBase.clientX + 40, clientY: westBase.clientY }));
              document.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, isPrimary: true, pointerId: 48 }));
              await new Promise((r) => setTimeout(r, 40));
              const westAfter = pop?.getBoundingClientRect();
              const westWidthDelta = Math.round((westAfter?.width || 0) - (westBefore?.width || 0));
              const westLeftDelta = Math.round((westAfter?.left || 0) - (westBefore?.left || 0));
              const westRightDelta = Math.round((westAfter?.right || 0) - (westBefore?.right || 0));
              return {
                handleVisible: handleVisibleBeforeChat,
                resizeZonesReady,
                westWidthDelta,
                westLeftDelta,
                westRightDelta,
                singleLayerCard,
                splitShellClear,
                splitCardGap,
                splitCardsStyled,
                handleVisibleWithChat,
                handleRestored,
                beforeW: Math.round(before?.width || 0),
                afterW: Math.round(after?.width || 0),
                beforeH: Math.round(before?.height || 0),
                afterH: Math.round(after?.height || 0),
                storedW: stored.selectionPopupWidth,
                storedH: stored.selectionPopupHeight,
                storedChatW: stored.selectionChatWidth,
                chatMinHeightOk,
                chatWidthBefore,
                chatWidthAfter,
                cardWidthBeforeChatResize,
                cardWidthAfterChatResize,
                storedWAfterChatResize,
                storedHAfterChatResize,
                storedChatAfterResize,
                hasFollowUp,
                footerLineRemoved,
                chatHeadLineInset,
                chatComposerPill,
                quickCount,
                cardQuickCount,
                quickLabelsAbsent,
                chatStartsClosed,
                headerClose,
                footerClose,
                exampleBlocks,
                chipCount,
                chatOpenAfterToggle,
                sideBySide,
                chatHasQuick,
                widthWithChat,
                widthAfterCollapse,
                heightAfterCollapse,
                chatClosed,
                threadPreserved,
                chatReopened,
                inputFocused,
                firstAnswer,
                firstStrong,
                firstListCount,
                firstCodeCount,
                traceTitle,
                traceStepCount,
                traceOpen,
                traceQuery,
                traceCount,
                cardAnim,
                chatAnim,
                chatHeadAnim,
                sourceStepsAnim,
                sourceTransition,
                formTransition,
                roundAnim,
                sourcesTag,
                sourcesCollapsed,
                sourcesSummary,
                sourcesExpanded,
                sourceHref,
                sourceTarget,
                sourceRel,
                sourceHost,
                sourceTitle,
                sourceSnippet,
                sourceImgCount,
                threadText: pop?.querySelector(".pi-s-followup-thread")?.textContent || "",
                roundCount: pop?.querySelectorAll(".pi-s-followup-round").length || 0,
                lastFollowUp: window.__lastFollowUpRequest || null,
                inputCleared: input.value === "",
              };
            })()))()`,
        ),
      );
      expect(studyExtrasState.handleVisible).toBe(true);
      expect(studyExtrasState.resizeZonesReady).toBe(true);
      expect(
        Math.abs(studyExtrasState.westWidthDelta + 40),
      ).toBeLessThanOrEqual(2);
      expect(Math.abs(studyExtrasState.westLeftDelta - 40)).toBeLessThanOrEqual(
        2,
      );
      expect(Math.abs(studyExtrasState.westRightDelta)).toBeLessThanOrEqual(1);
      expect(studyExtrasState.singleLayerCard).toBe(true);
      expect(studyExtrasState.splitShellClear).toBe(true);
      expect(Math.abs(studyExtrasState.splitCardGap - 12)).toBeLessThanOrEqual(
        1,
      );
      expect(studyExtrasState.splitCardsStyled).toBe(true);
      expect(studyExtrasState.afterW).toBeGreaterThan(
        studyExtrasState.beforeW + 40,
      );
      expect(studyExtrasState.afterH).toBeGreaterThan(
        studyExtrasState.beforeH + 20,
      );
      expect(
        Math.abs(studyExtrasState.storedW - studyExtrasState.afterW),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(studyExtrasState.storedH - studyExtrasState.afterH),
      ).toBeLessThanOrEqual(1);
      expect(studyExtrasState.hasFollowUp).toBe(true);
      expect(studyExtrasState.footerLineRemoved).toBe(true);
      expect(studyExtrasState.chatHeadLineInset).toBe(true);
      expect(studyExtrasState.chatComposerPill).toBe(true);
      expect(studyExtrasState.quickCount).toBe(0);
      expect(studyExtrasState.cardQuickCount).toBe(0);
      expect(studyExtrasState.quickLabelsAbsent).toBe(true);
      expect(studyExtrasState.chatStartsClosed).toBe(true);
      expect(studyExtrasState.headerClose).toBe(true);
      expect(studyExtrasState.footerClose).toBe(false);
      expect(studyExtrasState.exampleBlocks).toBe(2);
      expect(studyExtrasState.chipCount).toBe(2);
      expect(studyExtrasState.chatOpenAfterToggle).toBe(true);
      expect(studyExtrasState.sideBySide).toBe(true);
      expect(studyExtrasState.chatHasQuick).toBe(false);
      expect(studyExtrasState.storedChatW).toBe(420);
      expect(studyExtrasState.handleVisibleWithChat).toBe(true);
      expect(studyExtrasState.chatMinHeightOk).toBe(true);
      expect(
        Math.abs(studyExtrasState.chatWidthBefore - 420),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(
          studyExtrasState.chatWidthAfter -
            (studyExtrasState.chatWidthBefore - 70),
        ),
      ).toBeLessThanOrEqual(2);
      expect(
        Math.abs(
          studyExtrasState.cardWidthAfterChatResize -
            studyExtrasState.cardWidthBeforeChatResize,
        ),
      ).toBeLessThanOrEqual(2);
      expect(
        Math.abs(
          studyExtrasState.storedChatAfterResize -
            studyExtrasState.chatWidthAfter,
        ),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(
          studyExtrasState.storedWAfterChatResize - studyExtrasState.storedW,
        ),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(
          studyExtrasState.storedHAfterChatResize - studyExtrasState.storedH,
        ),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(
          studyExtrasState.heightAfterCollapse - studyExtrasState.storedH,
        ),
      ).toBeLessThanOrEqual(2);
      expect(studyExtrasState.handleRestored).toBe(true);
      expect(studyExtrasState.widthWithChat).toBeGreaterThan(
        studyExtrasState.widthAfterCollapse + 200,
      );
      expect(studyExtrasState.chatClosed).toBe(true);
      expect(studyExtrasState.threadPreserved).toBe(true);
      expect(studyExtrasState.chatReopened).toBe(true);
      expect(studyExtrasState.inputFocused).toBe(true);
      expect(studyExtrasState.firstAnswer).toContain("补充说明：再举个例子");
      expect(studyExtrasState.firstStrong).toBe("补充说明");
      expect(studyExtrasState.firstListCount).toBe(2);
      expect(studyExtrasState.firstCodeCount).toBe(1);
      expect(studyExtrasState.traceTitle).toBe("已联网搜索 1 次");
      expect(studyExtrasState.traceStepCount).toBe(1);
      expect(studyExtrasState.traceOpen).toBe(true);
      expect(studyExtrasState.traceQuery).toBe("yield keyword");
      expect(studyExtrasState.traceCount).toBe("2 条结果");
      expect(studyExtrasState.sourcesTag).toBe("DETAILS");
      expect(studyExtrasState.sourcesCollapsed).toBe(true);
      expect(studyExtrasState.sourcesSummary).toBe("来源 (1)");
      expect(studyExtrasState.sourcesExpanded).toBe(true);
      expect(studyExtrasState.cardAnim).toContain("pi-s-in");
      expect(studyExtrasState.chatAnim).toContain("pi-s-in");
      expect(studyExtrasState.chatHeadAnim).toBe("pi-s-in-x");
      expect(studyExtrasState.sourceStepsAnim).toContain("pi-s-in");
      expect(studyExtrasState.roundAnim).toContain("pi-s-in");
      expect(studyExtrasState.sourceTransition).not.toBe("0s");
      expect(studyExtrasState.formTransition).not.toBe("0s");

      // Emulating prefers-reduced-motion: reduce must disable animations on the popover card and chat pane.
      await client.send("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-reduced-motion", value: "reduce" }],
      });
      const reducedMotionState = JSON.parse(
        await evaluate(
          client,
          `JSON.stringify({
            cardAnim: getComputedStyle(document.querySelector(".pi-s-card-pane")).animationName,
            chatAnim: getComputedStyle(document.querySelector(".pi-s-chat-pane")).animationName,
            chatHeadAnim: getComputedStyle(document.querySelector(".pi-s-chat-head")).animationName,
          })`,
        ),
      );
      await client.send("Emulation.setEmulatedMedia", { features: [] });
      expect(reducedMotionState.cardAnim).toBe("none");
      expect(reducedMotionState.chatAnim).toBe("none");
      expect(reducedMotionState.chatHeadAnim).toBe("none");
      expect(studyExtrasState.sourceHref).toBe("https://www.example.com/docs");
      expect(studyExtrasState.sourceTarget).toBe("_blank");
      expect(studyExtrasState.sourceRel).toBe("noopener noreferrer");
      expect(studyExtrasState.sourceHost).toBe("example.com");
      expect(studyExtrasState.sourceTitle).toBe("Example <b>Source</b>");
      expect(studyExtrasState.sourceSnippet).toContain("Snippet <img");
      expect(studyExtrasState.sourceImgCount).toBe(0);
      expect(studyExtrasState.threadText).toContain("自定义问题");
      expect(studyExtrasState.roundCount).toBe(2);
      expect(studyExtrasState.inputCleared).toBe(true);
      expect(studyExtrasState.lastFollowUp).toMatchObject({
        type: "FOLLOW_UP_STUDY",
        text: "ubiquitous",
        translation: "无处不在的",
        question: "自定义问题",
      });
      expect(studyExtrasState.lastFollowUp.history).toEqual([
        {
          q: "再举个例子",
          a: "**补充说明**：再举个例子\n\n- 要点一\n- 要点二\n\n`yield` 关键字",
        },
      ]);

      // On narrow viewports the side chat replaces the card instead of squeezing two columns.
      await client.send("Emulation.setDeviceMetricsOverride", {
        width: 880,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await evaluate(
        client,
        `window.__triggerMessage({ type: "TRANSLATE_SELECTION", selectionText: "ubiquitous" })`,
      );
      await waitForValue(
        client,
        `Boolean(document.querySelector(".pi-trans-selection-popover .pi-s-followup-toggle"))`,
        5000,
        "narrow study popover ready",
      );
      const narrowChatState = JSON.parse(
        await evaluate(
          client,
          `(async () => JSON.stringify(await (async () => {
              const pop = document.querySelector(".pi-trans-selection-popover");
              pop?.querySelector(".pi-s-followup-toggle")?.click();
              await new Promise((r) => setTimeout(r, 20));
              const cardPane = pop?.querySelector(".pi-s-card-pane");
              const chatPane = pop?.querySelector(".pi-s-chat-pane");
              const chatRect = chatPane?.getBoundingClientRect();
              const popRect = pop?.getBoundingClientRect();
              const overlayOpen = Boolean(pop?.classList.contains("has-chat") && pop?.classList.contains("is-chat-overlay"));
              const cardHidden = cardPane ? getComputedStyle(cardPane).display === "none" : false;
              const chatVisible = chatPane ? getComputedStyle(chatPane).display !== "none" && !chatPane.hidden : false;
              const popStyle = pop ? getComputedStyle(pop) : null;
              const chatStyle = chatPane ? getComputedStyle(chatPane) : null;
              const insetL = chatRect && popRect ? chatRect.left - popRect.left : -1;
              const insetR = chatRect && popRect ? popRect.right - chatRect.right : -1;
              const insetT = chatRect && popRect ? chatRect.top - popRect.top : -1;
              const insetB = chatRect && popRect ? popRect.bottom - chatRect.bottom : -1;
              const overlaySingleCard = Boolean(popRect && chatRect && popStyle && chatStyle && popStyle.backgroundColor === "rgba(0, 0, 0, 0)" && chatStyle.backgroundColor === "rgb(255, 255, 255)" && parseFloat(chatStyle.borderTopLeftRadius) >= 10 && chatStyle.boxShadow !== "none" && Math.abs(insetL) <= 1 && Math.abs(insetR) <= 1 && Math.abs(insetT) <= 1 && Math.abs(insetB) <= 1);
              const chatTallEnough = Boolean(chatRect && popRect && Math.abs(chatRect.height - popRect.height) <= 2 && chatRect.height >= 250);
              const overlayQuickCount = chatPane?.querySelectorAll(".pi-s-followup-quick-btn").length || 0;
              const overlayHasInput = Boolean(chatPane?.querySelector(".pi-s-followup-input"));
              const overlayCloseBtn = chatPane?.querySelector(".pi-s-chat-close");
              const overlayCloseVisible = overlayCloseBtn ? getComputedStyle(overlayCloseBtn).display !== "none" : false;
              const cardQuickInOverlay = cardPane?.querySelectorAll(".pi-s-followup-quick-btn").length || 0;
              const handle = pop?.querySelector(".pi-rz>.se");
              const hr = handle?.getBoundingClientRect();
              const dragBase = { bubbles: true, button: 0, isPrimary: true, pointerId: 47, clientX: (hr?.left || 0) + 4, clientY: (hr?.top || 0) + 4 };
              handle?.dispatchEvent(new PointerEvent("pointerdown", dragBase));
              document.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, isPrimary: true, pointerId: 47, clientX: dragBase.clientX + 2000, clientY: dragBase.clientY }));
              document.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, isPrimary: true, pointerId: 47, clientX: dragBase.clientX + 3000, clientY: dragBase.clientY }));
              document.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, isPrimary: true, pointerId: 47, clientX: dragBase.clientX + 3000, clientY: dragBase.clientY }));
              await new Promise((r) => setTimeout(r, 40));
              const resizedPopRect = pop?.getBoundingClientRect();
              const resizedStoredW = (await chrome.storage.local.get({ selectionPopupWidth: 0 })).selectionPopupWidth;
              const resizedChatRect = chatPane?.getBoundingClientRect();
              const resizeWidthConsistent = Boolean(resizedPopRect && Math.abs(resizedPopRect.width - resizedStoredW) <= 1 && resizedPopRect.right <= window.innerWidth - 7);
              const overlayStillSingle = Boolean(resizedChatRect && resizedPopRect && Math.abs(resizedChatRect.width - resizedPopRect.width) <= 1 && Math.abs(resizedChatRect.height - resizedPopRect.height) <= 1);
              pop?.querySelector(".pi-s-chat-collapse")?.click();
              await new Promise((r) => setTimeout(r, 20));
              const overlayClosed = !pop?.classList.contains("has-chat") && !pop?.classList.contains("is-chat-overlay");
              const cardRestored = cardPane ? getComputedStyle(cardPane).display !== "none" : false;
              const restoredQuickCount = cardPane?.querySelectorAll(".pi-s-followup-quick-btn").length || 0;
              pop?.querySelector(".pi-s-close")?.click();
              return { overlayOpen, cardHidden, chatVisible, overlaySingleCard, chatTallEnough, overlayQuickCount, overlayHasInput, cardQuickInOverlay, overlayCloseVisible, resizeWidthConsistent, overlayStillSingle, overlayClosed, cardRestored, restoredQuickCount };
            })()))()`,
        ),
      );
      expect(narrowChatState).toEqual({
        overlayOpen: true,
        cardHidden: true,
        chatVisible: true,
        overlaySingleCard: true,
        chatTallEnough: true,
        overlayQuickCount: 0,
        overlayHasInput: true,
        cardQuickInOverlay: 0,
        overlayCloseVisible: true,
        resizeWidthConsistent: true,
        overlayStillSingle: true,
        overlayClosed: true,
        cardRestored: true,
        restoredQuickCount: 0,
      });
      await client.send("Emulation.setDeviceMetricsOverride", {
        width: 1280,
        height: 1800,
        deviceScaleFactor: 1,
        mobile: false,
      });

      await evaluate(
        client,
        `window.__triggerMessage({ type: "TRANSLATE_SELECTION", selectionText: "apple" })`,
      );
      await waitForValue(
        client,
        `document.querySelector(".pi-trans-selection-popover .pi-s-body")?.textContent === "苹果"`,
        5000,
        "simple study popover ready",
      );
      const simplePopState = JSON.parse(
        await evaluate(
          client,
          `JSON.stringify({
              hasMeta: Boolean(document.querySelector(".pi-trans-selection-popover .pi-s-meta")),
              hasStudy: Boolean(document.querySelector(".pi-trans-selection-popover .pi-s-study")),
            })`,
        ),
      );
      expect(simplePopState).toEqual({ hasMeta: false, hasStudy: false });

      // Complex single-line sentence in Study Mode renders analysis without echoing source sentence in header.
      await evaluate(
        client,
        `window.__triggerMessage({ type: "TRANSLATE_SELECTION", selectionText: "Not only did the team ship on time, they also cut latency in half." })`,
      );
      await waitForValue(
        client,
        `Boolean(document.querySelector(".pi-trans-selection-popover .pi-s-study")?.textContent.includes("Not only"))`,
        5000,
        "sentence study popover ready",
      );
      const sentPopState = JSON.parse(
        await evaluate(
          client,
          `JSON.stringify({
              hasMeta: Boolean(document.querySelector(".pi-trans-selection-popover .pi-s-meta")),
              body: document.querySelector(".pi-trans-selection-popover .pi-s-body")?.textContent || "",
              studyText: document.querySelector(".pi-trans-selection-popover .pi-s-study")?.textContent || "",
              imgCount: document.querySelectorAll(".pi-trans-selection-popover img").length,
              xssUndefined: typeof window.__xss === "undefined",
            })`,
        ),
      );
      expect(sentPopState.hasMeta).toBe(false);
      expect(sentPopState.body).toBe("团队不仅按时交付，还将延迟减半。");
      expect(sentPopState.studyText).toContain("<img src=x");
      expect(sentPopState.imgCount).toBe(0);
      expect(sentPopState.xssUndefined).toBe(true);

      // Real DOM Range selection captures containing sentence context, popover exposes Listen when ttsEnabled=true,
      // and standalone SPEAK_SELECTION plays /v1/audio/speech via AudioContext and renders .pi-trans-speech-bar.
      const ctxTtsState = await evaluate(
        client,
        `(async () => {
            const p = document.createElement("p");
            p.id = "study-ctx-p";
            p.textContent = "Intro sentence. He forsook the old habit quietly. Outro sentence.";
            document.body.appendChild(p);
            const tn = p.firstChild;
            const range = document.createRange();
            const start = tn.nodeValue.indexOf("forsook");
            range.setStart(tn, start);
            range.setEnd(tn, start + 7);
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
            try {
              await chrome.storage.local.set({ ttsEnabled: true });
              await window.__triggerMessage({ type: "TRANSLATE_SELECTION", selectionText: "forsook" });
              let deadline = Date.now() + 4000;
              while (Date.now() < deadline) {
                if (document.querySelector(".pi-trans-selection-popover .pi-s-pos")?.textContent === "v. → forsake") break;
                await new Promise((r) => setTimeout(r, 25));
              }
              const pop = document.querySelector(".pi-trans-selection-popover");
              const popoverHasSpeakBtn = Boolean(pop?.querySelector(".pi-s-speak"));
              const pos = pop?.querySelector(".pi-s-pos")?.textContent || "";
              window.__lastSpeakRequest = null;
              window.__holdSpeak = true;
              const popoverSpeakBtn = pop?.querySelector(".pi-s-speak");
              popoverSpeakBtn?.click();
              let speakDeadline = Date.now() + 4000;
              while (Date.now() < speakDeadline) {
                if (window.__lastSpeakRequest?.text === "forsook" && popoverSpeakBtn?.textContent === "正在合成语音…") break;
                await new Promise((r) => setTimeout(r, 25));
              }
              const inlineSpeakRequestedText = window.__lastSpeakRequest?.text || "";
              const inlineSpeakLoadingLabel = popoverSpeakBtn?.textContent || "";
              const inlineSpeakLoadingBar = Boolean(document.querySelector(".pi-trans-speech-bar"));
              window.__resolveSpeakSuccess?.();
              speakDeadline = Date.now() + 4000;
              while (Date.now() < speakDeadline) {
                if (popoverSpeakBtn?.textContent !== "正在合成语音…") break;
                await new Promise((r) => setTimeout(r, 25));
              }
              if (popoverSpeakBtn?.textContent === "停止") {
                popoverSpeakBtn.click();
                speakDeadline = Date.now() + 2000;
                while (Date.now() < speakDeadline) {
                  if (popoverSpeakBtn?.textContent === "朗读原文") break;
                  await new Promise((r) => setTimeout(r, 25));
                }
              }
              const inlineSpeakResetLabel = popoverSpeakBtn?.textContent || "";
              window.__holdSpeak = false;
              window.__resolveSpeakSuccess = null;
              window.__lastSpeakRequest = null;
              document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

              // Trigger standalone right-click SPEAK_SELECTION
              window.__lastSpeakRequest = null;
              await window.__triggerMessage({ type: "SPEAK_SELECTION", selectionText: "forsook" });
              deadline = Date.now() + 4000;
              while (Date.now() < deadline) {
                if (window.__lastSpeakRequest && document.querySelector(".pi-trans-speech-bar")) break;
                await new Promise((r) => setTimeout(r, 25));
              }
              const barRole = document.querySelector(".pi-trans-speech-bar")?.getAttribute("role") || "";
              const speakRequestedText = window.__lastSpeakRequest?.text || "";
              document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
              const barAfterEsc = Boolean(document.querySelector(".pi-trans-speech-bar"));

              // Clear selection and verify empty SPEAK_SELECTION shows alert speech bar cleanly
              sel.removeAllRanges();
              await window.__triggerMessage({ type: "SPEAK_SELECTION", selectionText: "" });
              await new Promise((r) => setTimeout(r, 30));
              const emptyBarRole = document.querySelector(".pi-trans-speech-bar")?.getAttribute("role") || "";
              document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
              return {
                capturedContext: window.__lastStudyRequest?.context || "",
                pos,
                popoverHasSpeakBtn,
                inlineSpeakRequestedText,
                inlineSpeakLoadingLabel,
                inlineSpeakLoadingBar,
                inlineSpeakResetLabel,
                barRole,
                speakRequestedText,
                barAfterEsc,
                emptyBarRole,
                xssUndefined: typeof window.__xss === "undefined",
              };
            } finally {
              sel.removeAllRanges();
            }
          })()`,
      );
      expect(ctxTtsState.capturedContext).toBe(
        "He forsook the old habit quietly.",
      );
      expect(ctxTtsState.pos).toBe("v. → forsake");
      expect(ctxTtsState.popoverHasSpeakBtn).toBe(true);
      expect(ctxTtsState.inlineSpeakRequestedText).toBe("forsook");
      expect(ctxTtsState.inlineSpeakLoadingLabel).toBe("正在合成语音…");
      expect(ctxTtsState.inlineSpeakLoadingBar).toBe(false);
      expect(ctxTtsState.inlineSpeakResetLabel).toBe("朗读原文");
      expect(ctxTtsState.barRole).toBe("status");
      expect(ctxTtsState.speakRequestedText).toBe("forsook");
      expect(ctxTtsState.barAfterEsc).toBe(false);
      expect(ctxTtsState.emptyBarRole).toBe("alert");
      expect(ctxTtsState.xssUndefined).toBe(true);

      // Verify in-page keyboard shortcuts toggle full-page translation (even with empty selection),
      // trigger TRANSLATE_SELECTION and rebound SPEAK_SELECTION, and are ignored inside focused <input> elements.
      const shortcutState = await evaluate(
        client,
        `(async () => {
            const p = document.getElementById("study-ctx-p");
            const tn = p.firstChild;
            const range = document.createRange();
            const start = tn.nodeValue.indexOf("forsook");
            range.setStart(tn, start);
            range.setEnd(tn, start + 7);
            const sel = window.getSelection();
            const inp = document.createElement("input");
            inp.id = "shortcut-ignore-input";
            document.body.appendChild(inp);
            try {
              // Empty selection: Alt+KeyP toggles full-page translation ON then OFF.
              sel.removeAllRanges();
              const hiddenBeforePageKey = document.documentElement.classList.contains("pi-trans-hidden");
              document.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyP", key: "π", altKey: true, bubbles: true, cancelable: true }));
              await new Promise((r) => setTimeout(r, 40));
              const hiddenAfterPageOn = document.documentElement.classList.contains("pi-trans-hidden");
              document.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyP", key: "π", altKey: true, bubbles: true, cancelable: true }));
              await new Promise((r) => setTimeout(r, 40));
              const hiddenAfterPageOff = document.documentElement.classList.contains("pi-trans-hidden");
              // Inside <input>, Alt+KeyP must NOT toggle page state.
              inp.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyP", key: "π", altKey: true, bubbles: true, cancelable: true }));
              await new Promise((r) => setTimeout(r, 40));
              const pageBlockedInInput = document.documentElement.classList.contains("pi-trans-hidden") === hiddenAfterPageOff;

              sel.removeAllRanges();
              sel.addRange(range);
              // Default Alt+KeyT opens selection popover.
              document.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyT", key: "†", altKey: true, bubbles: true, cancelable: true }));
              let deadline = Date.now() + 4000;
              while (Date.now() < deadline) {
                if (document.querySelector(".pi-trans-selection-popover .pi-s-pos")?.textContent === "v. → forsake") break;
                await new Promise((r) => setTimeout(r, 25));
              }
              const transOpened = Boolean(document.querySelector(".pi-trans-selection-popover .pi-s-pos")?.textContent === "v. → forsake");
              document.querySelector(".pi-trans-selection-popover .pi-s-close")?.click();

              // Rebind shortcutSpeakSelection to Ctrl+Shift+KeyL and press it.
              await chrome.storage.local.set({ shortcutSpeakSelection: "Ctrl+Shift+KeyL" });
              window.__lastSpeakRequest = null;
              document.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyL", key: "L", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
              deadline = Date.now() + 4000;
              while (Date.now() < deadline) {
                if (window.__lastSpeakRequest && document.querySelector(".pi-trans-speech-bar")) break;
                await new Promise((r) => setTimeout(r, 25));
              }
              const speakOpened = Boolean(document.querySelector(".pi-trans-speech-bar"));
              document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

              // Inside <input>, shortcut must NOT trigger popover.
              inp.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyT", key: "†", altKey: true, bubbles: true, cancelable: true }));
              await new Promise((r) => setTimeout(r, 40));
              const blockedInInput = document.querySelector(".pi-trans-selection-popover") === null;
              return { hiddenBeforePageKey, hiddenAfterPageOn, hiddenAfterPageOff, pageBlockedInInput, transOpened, speakOpened, blockedInInput };
            } finally {
              sel.removeAllRanges();
              inp.remove();
            }
          })()`,
      );
      expect(shortcutState).toEqual({
        hiddenBeforePageKey: true,
        hiddenAfterPageOn: false,
        hiddenAfterPageOff: true,
        pageBlockedInInput: true,
        transOpened: true,
        speakOpened: true,
        blockedInInput: true,
      });

      expect(exceptions).toEqual([]);
    });

    test("options.html verifies custom searchable pickers, live model fetch XSS safety, lazy 8-language locales, shortcuts, and TTS tab", async () => {
      exceptions.length = 0;
      if (!client) throw new Error("CDP client not initialized");
      await client.send("Emulation.clearDeviceMetricsOverride");
      await client.navigate(`${baseUrl}/options.html`);
      await waitForValue(
        client,
        `(() => {
            const badge = document.getElementById("ext-version-badge");
            const pill = document.getElementById("ai-status-pill");
            const navItems = document.querySelectorAll("[data-nav-target]");
            return (
              badge &&
              badge.textContent.trim() === "v0.6.0" &&
              navItems.length === 6 &&
              pill &&
              pill.textContent.includes("MiniMax-M3.1-Flash")
            );
          })()`,
        8000,
        "options page rendering",
      );

      // Trigger TEST_CONNECTION XSS-safe error check, then verify custom dropdown search, Base URL disclosure, and tab nav.
      await evaluate(
        client,
        `(() => {
            const testBtn = document.getElementById("test-connection-btn");
            if (testBtn) testBtn.click();
            return true;
          })()`,
      );

      await waitForValue(
        client,
        `(() => {
            const result = document.getElementById("test-result");
            return result && result.textContent.includes("AUTH_ERROR");
          })()`,
        5000,
        "test connection result",
      );

      // Trigger on-demand live model refresh and verify XSS-safe rendering + live new-model highlighting.
      await evaluate(
        client,
        `(() => {
            const btn = document.getElementById("refresh-models-btn");
            if (btn) btn.click();
            return true;
          })()`,
      );
      await waitForValue(
        client,
        `(() => {
            const note = document.getElementById("model-fetch-status");
            return note && note.textContent.includes("MiniMax") === false && note.textContent.includes("1 个未收录新模型");
          })()`,
        5000,
        "live model refresh result",
      );
      const liveFetchState = JSON.parse(
        await evaluate(
          client,
          `JSON.stringify((() => {
              document.getElementById("model-picker-trigger").click();
              const liveOpt = document.querySelector('#model-picker [data-option-value="MiniMax-M4-Live-Preview"]');
              const liveOptText = liveOpt ? liveOpt.textContent : "";
              const injectedImgs = document.querySelectorAll("#model-picker img, #model-fetch-status img").length;
              document.getElementById("model-picker-trigger").click();
              const catalogDateText = document.getElementById("about-catalog-value")?.textContent || "";
              return {
                hasLiveOpt: Boolean(liveOpt),
                liveOptText,
                injectedImgs,
                catalogDateText,
                xssUndefined: typeof window.__xss === "undefined",
              };
            })())`,
        ),
      );
      expect(liveFetchState.hasLiveOpt).toBe(true);
      expect(liveFetchState.liveOptText).toContain("新模型");
      expect(liveFetchState.injectedImgs).toBe(0);
      expect(liveFetchState.catalogDateText).toMatch(/20\d{2}-\d{2}-\d{2}/);
      expect(liveFetchState.xssUndefined).toBe(true);

      const navState = JSON.parse(
        await evaluate(
          client,
          `JSON.stringify((() => {
              const prefNav = document.querySelector('[data-nav-target="preferences"]');
              const ttsNav = document.querySelector('[data-nav-target="tts"]');
              const shortcutsNav = document.querySelector('[data-nav-target="shortcuts"]');
              const usageNav = document.querySelector('[data-nav-target="usage"]');
              const guideNav = document.querySelector('[data-nav-target="guide"]');
              const aiNav = document.querySelector('[data-nav-target="ai"]');
              prefNav.click();
              const prefsVisible = !document.getElementById("preferences-section").hidden;
              const aiHiddenOnPrefs = document.getElementById("ai-section").hidden;
              ttsNav.click();
              const ttsVisible = !document.getElementById("tts-section").hidden;
              const prefsHiddenOnTts = document.getElementById("preferences-section").hidden;
              shortcutsNav.click();
              const shortcutsVisible = !document.getElementById("shortcuts-section").hidden;
              const ttsHiddenOnShortcuts = document.getElementById("tts-section").hidden;
              usageNav.click();
              const usageVisible = !document.getElementById("usage-section").hidden;
              guideNav.click();
              const guideVisible = !document.getElementById("guide-section").hidden;
              aiNav.click();
              const aiVisibleBack = !document.getElementById("ai-section").hidden;
              return { prefsVisible, aiHiddenOnPrefs, ttsVisible, prefsHiddenOnTts, shortcutsVisible, ttsHiddenOnShortcuts, usageVisible, guideVisible, aiVisibleBack };
            })())`,
        ),
      );
      expect(navState).toEqual({
        prefsVisible: true,
        aiHiddenOnPrefs: true,
        ttsVisible: true,
        prefsHiddenOnTts: true,
        shortcutsVisible: true,
        ttsHiddenOnShortcuts: true,
        usageVisible: true,
        guideVisible: true,
        aiVisibleBack: true,
      });

      const optionsState = JSON.parse(
        await evaluate(
          client,
          `JSON.stringify((() => {
              const badge = document.getElementById("ext-version-badge");
              const pill = document.getElementById("ai-status-pill");
              const thinking = document.getElementById("thinking-info");
              const testResult = document.getElementById("test-result");
              const badgeText = badge ? badge.textContent.trim() : "";
              const pillText = pill ? pill.textContent : "";
              const activeView = document.querySelector(".view-section:not([hidden])");
              const viewAnim = activeView ? getComputedStyle(activeView).animationName : "";
              const cardTransition = document.querySelector(".surface-card")
                ? getComputedStyle(document.querySelector(".surface-card")).transitionDuration
                : "";
              const bodyBg = getComputedStyle(document.body).backgroundImage;
              const thinkingText = thinking ? thinking.textContent : "";
              const testResultText = testResult ? testResult.textContent : "";
              const injectedImgCount = document.querySelectorAll("#test-result img").length;
              const nativeSelectCount = document.querySelectorAll("select").length;
              const baseUrlInitiallyHidden = document.getElementById("baseurl-panel").hidden;
              document.getElementById("baseurl-toggle-btn").click();
              const baseUrlAfterToggle = !document.getElementById("baseurl-panel").hidden;

              // Open custom provider picker and verify built-in + custom providers and search filtering.
              const providerTrigger = document.getElementById("provider-picker-trigger");
              providerTrigger.click();
              const providerCount = document.querySelectorAll('#provider-picker [role="option"]').length;
              const providerSearch = document.getElementById("provider-picker-search");
              providerSearch.value = "openrouter";
              providerSearch.dispatchEvent(new Event("input", { bubbles: true }));
              const filteredProviderCount = document.querySelectorAll('#provider-picker [role="option"]').length;
              document.querySelector('#provider-picker [data-option-value="openrouter"]').click();

              // Open custom model picker on OpenRouter and verify fast search filtering.
              document.getElementById("model-picker-trigger").click();
              const openRouterModelCount = document.querySelectorAll('#model-picker [role="option"]').length;
              const modelSearch = document.getElementById("model-picker-search");
              modelSearch.value = "claude";
              modelSearch.dispatchEvent(new Event("input", { bubbles: true }));
              const filteredModelCount = document.querySelectorAll('#model-picker [role="option"]').length;
              modelSearch.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

              // Restore saved config cleanly.
              document.getElementById("reset-config-btn").click();

              return {
                badge: badgeText,
                pillText,
                viewAnim,
                cardTransition,
                bodyBg,
                thinkingText,
                testResultText,
                nativeSelectCount,
                baseUrlInitiallyHidden,
                baseUrlAfterToggle,
                providerCount,
                filteredProviderCount,
                openRouterModelCount,
                filteredModelCount,
                injectedImgCount,
                xssUndefined: typeof window.__xss === "undefined",
              };
            })())`,
        ),
      );
      expect(optionsState.badge).toBe("v0.6.0");
      expect(optionsState.pillText).toContain("minimax-cn/MiniMax-M3.1-Flash");
      expect(optionsState.viewAnim).toContain("pi-opt-in");
      expect(optionsState.cardTransition).not.toBe("0s");
      expect(optionsState.bodyBg).toContain("radial-gradient");
      expect(optionsState.thinkingText).toContain("low");
      expect(optionsState.testResultText).toContain("AUTH_ERROR");
      expect(optionsState.nativeSelectCount).toBe(0);
      expect(optionsState.baseUrlInitiallyHidden).toBe(true);
      expect(optionsState.baseUrlAfterToggle).toBe(true);
      expect(optionsState.providerCount).toBeGreaterThanOrEqual(42);
      expect(optionsState.filteredProviderCount).toBe(1);
      expect(optionsState.openRouterModelCount).toBeGreaterThan(100);
      expect(optionsState.filteredModelCount).toBeGreaterThan(0);
      expect(optionsState.filteredModelCount).toBeLessThan(
        optionsState.openRouterModelCount,
      );
      expect(optionsState.injectedImgCount).toBe(0);
      expect(optionsState.xssUndefined).toBe(true);

      // Verify settings page i18n switches only after saving preferences.
      const i18nState = JSON.parse(
        await evaluate(
          client,
          `JSON.stringify((() => {
              const initialLang = document.documentElement.lang;
              const initialTitle = document.title;
              document.querySelector('[data-nav-target="preferences"]').click();
              const hasDisplayModeRadios = Boolean(
                document.getElementById("display-mode-bilingual") ||
                  document.getElementById("display-mode-replace"),
              );
              const selectionFastChecked = Boolean(
                document.getElementById("selection-mode-fast")?.checked,
              );
              const selectionStudyRadio = document.getElementById("selection-mode-study");
              if (selectionStudyRadio) selectionStudyRadio.click();
              const ttsInsidePrefs = Boolean(document.querySelector("#preferences-section #tts-enabled-input"));
              document.querySelector('[data-nav-target="tts"]').click();
              const ttsToggle = document.getElementById("tts-enabled-input");
              const ttsPanel = document.getElementById("tts-panel");
              const ttsInitiallyHidden = Boolean(ttsPanel?.hidden);
              ttsToggle.checked = true;
              ttsToggle.dispatchEvent(new Event("change", { bubbles: true }));
              const ttsVisibleWhenChecked = Boolean(ttsPanel && !ttsPanel.hidden);
              document.getElementById("tts-fill-from-ai-btn").click();
              const ttsFilledKey = document.getElementById("tts-apikey-input").value;
              const ttsFilledUrl = document.getElementById("tts-baseurl-input").value;
              ttsToggle.checked = false;
              ttsToggle.dispatchEvent(new Event("change", { bubbles: true }));
              const ttsHiddenAgain = Boolean(ttsPanel?.hidden);
              document.querySelector('[data-nav-target="shortcuts"]').click();
              const pageInput = document.getElementById("shortcut-page-input");
              const transInput = document.getElementById("shortcut-translate-input");
              const speakInput = document.getElementById("shortcut-speak-input");
              const initialPageLabel = pageInput.value;
              const isMac = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || "");
              // Record valid non-reserved combo for page toggle shortcut.
              pageInput.click();
              pageInput.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyM", key: "m", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
              const recordedPageLabel = pageInput.value;
              // Reserved browser shortcut (Cmd/Ctrl+C) is rejected without overwriting previous draft.
              transInput.click();
              transInput.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyC", key: "c", metaKey: isMac, ctrlKey: !isMac, bubbles: true, cancelable: true }));
              const reservedErr = document.getElementById("shortcuts-error").textContent;
              transInput.dispatchEvent(new KeyboardEvent("keydown", { code: "Escape", key: "Escape", bubbles: true, cancelable: true }));
              const keptAfterReserved = transInput.value;
              transInput.click();
              transInput.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyK", key: "k", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
              const recordedLabel = transInput.value;
              // Live conflict check blocks duplicate shortcut while keeping recording active.
              speakInput.click();
              speakInput.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyK", key: "k", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
              const conflictErr = document.getElementById("shortcuts-error").textContent;
              speakInput.dispatchEvent(new KeyboardEvent("keydown", { code: "Escape", key: "Escape", bubbles: true, cancelable: true }));
              // Clear page & speak, save valid shortcuts, then reset defaults
              document.getElementById("shortcut-page-clear-btn").click();
              const clearedPageLabel = pageInput.value;
              document.getElementById("shortcut-speak-clear-btn").click();
              document.getElementById("save-shortcuts-btn").click();
              const savedAfterClear = speakInput.value;
              document.getElementById("reset-shortcuts-btn").click();
              const resetPageLabel = pageInput.value;
              const resetTransLabel = transInput.value;
              document.querySelector('[data-nav-target="preferences"]').click();
              const hasTargetLangInput = Boolean(document.getElementById("target-lang-input"));
              const hasTargetLangSearch = Boolean(document.getElementById("target-lang-picker-search"));
              document.getElementById("target-lang-picker-trigger").click();
              const targetLangValues = Array.from(
                document.querySelectorAll('#target-lang-picker [role="option"]'),
              ).map((el) => el.getAttribute("data-option-value"));
              document.querySelector('#target-lang-picker [data-option-value="English"]').click();
              const langBeforeSave = document.documentElement.lang;
              document.getElementById("save-prefs-btn").click();
              return { initialLang, initialTitle, hasDisplayModeRadios, selectionFastChecked, ttsInsidePrefs, ttsInitiallyHidden, ttsVisibleWhenChecked, ttsFilledKey, ttsFilledUrl, ttsHiddenAgain, initialPageLabel, recordedPageLabel, reservedErr, keptAfterReserved, recordedLabel, conflictErr, clearedPageLabel, savedAfterClear, resetPageLabel, resetTransLabel, hasTargetLangInput, hasTargetLangSearch, targetLangValues, langBeforeSave };
            })())`,
        ),
      );
      expect(i18nState.initialLang).toBe("zh-CN");
      expect(i18nState.initialTitle).toBe("Pi Browser Translation — 设置");
      expect(i18nState.hasDisplayModeRadios).toBe(false);
      expect(i18nState.selectionFastChecked).toBe(true);
      expect(i18nState.ttsInsidePrefs).toBe(false);
      expect(i18nState.ttsInitiallyHidden).toBe(true);
      expect(i18nState.ttsVisibleWhenChecked).toBe(true);
      expect(i18nState.ttsFilledKey).toBe("sk-test-minimax");
      expect(i18nState.ttsFilledUrl).toContain("http");
      expect(i18nState.ttsHiddenAgain).toBe(true);
      expect(i18nState.initialPageLabel).toMatch(/^(Option|Alt) \+ P$/);
      expect(i18nState.recordedPageLabel).toBe("Ctrl + Shift + M");
      expect(i18nState.reservedErr).toContain("保留");
      expect(i18nState.keptAfterReserved).toMatch(/^(Option|Alt) \+ T$/);
      expect(i18nState.recordedLabel).toBe("Ctrl + Shift + K");
      expect(i18nState.conflictErr).toContain("不能相同");
      expect(i18nState.clearedPageLabel).toBe("未设置");
      expect(i18nState.savedAfterClear).toBe("未设置");
      expect(i18nState.resetPageLabel).toMatch(/^(Option|Alt) \+ P$/);
      expect(i18nState.resetTransLabel).toMatch(/^(Option|Alt) \+ T$/);
      expect(i18nState.hasTargetLangInput).toBe(false);
      expect(i18nState.hasTargetLangSearch).toBe(false);
      expect(i18nState.targetLangValues).toEqual([
        "Simplified Chinese",
        "Traditional Chinese",
        "English",
        "Japanese",
        "Korean",
        "French",
        "Russian",
        "Hindi",
      ]);
      expect(i18nState.langBeforeSave).toBe("zh-CN");

      await waitForValue(
        client,
        `document.documentElement.lang === "en" && document.getElementById("prefs-status").textContent === "Preferences saved"`,
        5000,
        "options page switched to English",
      );
      const savedSelectionMode = await evaluate(
        client,
        `chrome.storage.local.get({ selectionMode: "fast" }).then((r) => r.selectionMode)`,
      );
      expect(savedSelectionMode).toBe("study");

      const englishState = JSON.parse(
        await evaluate(
          client,
          `JSON.stringify((() => {
              const title = document.title;
              const navLabels = Array.from(document.querySelectorAll("[data-nav-target]")).map((el) => el.textContent.trim());
              const savePrefsBtn = document.getElementById("save-prefs-btn").textContent.trim();
              const pillText = document.getElementById("ai-status-text").textContent.trim();
              document.querySelector('[data-nav-target="ai"]').click();
              const saveConfigBtn = document.getElementById("save-config-btn").textContent.trim();
              const testBtn = document.getElementById("test-connection-btn").textContent.trim();
              const thinkingText = document.getElementById("thinking-info").textContent.trim();
              const baseUrlMeta = document.getElementById("baseurl-toggle-meta").textContent.trim();
              document.getElementById("provider-picker-trigger").click();
              const zaiLabel = document.querySelector('#provider-picker [data-option-value="zai-coding-cn"]').textContent.trim();
              const searchPlaceholder = document.getElementById("provider-picker-search").getAttribute("placeholder");
              const clearLabel = document.querySelector("#provider-picker .cselect-search-clear").getAttribute("aria-label");
              document.getElementById("provider-picker-trigger").click();
              document.querySelector('[data-nav-target="guide"]').click();
              const guideText = document.getElementById("guide-section").textContent;
              const aiText = document.getElementById("ai-section").textContent;
              const cjkMatches = aiText.match(/[\\u4e00-\\u9fff]+/g) || [];
              document.querySelector('[data-nav-target="ai"]').click();
              document.getElementById("test-connection-btn").click();
              return {
                title,
                navLabels,
                savePrefsBtn,
                pillText,
                saveConfigBtn,
                testBtn,
                thinkingText,
                baseUrlMeta,
                zaiLabel,
                searchPlaceholder,
                clearLabel,
                guideHasEnglishStep: guideText.includes("Right-click any webpage"),
                unexpectedCjkInAi: cjkMatches.join(" | "),
              };
            })())`,
        ),
      );
      expect(englishState.title).toBe("Pi Browser Translation — Settings");
      expect(englishState.navLabels).toEqual([
        "Model",
        "Preferences",
        "Read Aloud",
        "Shortcuts",
        "Usage",
        "Guide & Privacy",
      ]);
      expect(englishState.savePrefsBtn).toBe("Save Preferences");
      expect(englishState.pillText).toBe(
        "Ready · minimax-cn/MiniMax-M3.1-Flash",
      );
      expect(englishState.saveConfigBtn).toBe("Save Settings");
      expect(englishState.testBtn).toBe("Test Connection");
      expect(englishState.thinkingText).toContain("Lowest thinking level: low");
      expect(englishState.baseUrlMeta).toBe("Default api.minimaxi.com");
      expect(englishState.zaiLabel).toContain("Z.AI Coding CN (Zhipu)");
      expect(englishState.searchPlaceholder).toContain("Search providers");
      expect(englishState.clearLabel).toBe("Clear search");
      expect(englishState.guideHasEnglishStep).toBe(true);
      expect(englishState.unexpectedCjkInAi).toBe("");

      await waitForValue(
        client,
        `document.getElementById("test-result").textContent.includes("Connection failed (AUTH_ERROR):")`,
        5000,
        "English test connection error wrapper",
      );

      // Verify additional newly supported locales (Japanese, Russian, Hindi, French, Traditional Chinese) render cleanly with zero horizontal overflow.
      const multiLocaleChecks = [
        {
          langValue: "Japanese",
          locale: "ja",
          expectedMenu: "翻訳 / 原文",
          expectNoHanInAi: false,
        },
        {
          langValue: "Russian",
          locale: "ru",
          expectedMenu: "Перевести / Оригинал",
          expectNoHanInAi: true,
        },
        {
          langValue: "Hindi",
          locale: "hi",
          expectedMenu: "अनुवाद / मूल",
          expectNoHanInAi: true,
        },
        {
          langValue: "French",
          locale: "fr",
          expectedMenu: "Traduire / Original",
          expectNoHanInAi: true,
        },
        {
          langValue: "Traditional Chinese",
          locale: "zh-TW",
          expectedMenu: "翻譯/原文",
          expectNoHanInAi: false,
        },
      ];

      for (const check of multiLocaleChecks) {
        await evaluate(
          client,
          `(() => {
              document.querySelector('[data-nav-target="preferences"]').click();
              document.getElementById("target-lang-picker-trigger").click();
              document.querySelector('#target-lang-picker [data-option-value=' + ${JSON.stringify(JSON.stringify(check.langValue))} + ']').click();
              document.getElementById("save-prefs-btn").click();
            })()`,
        );
        await waitForValue(
          client,
          `document.documentElement.lang === ${JSON.stringify(check.locale)}`,
          5000,
          `options page switched to ${check.locale}`,
        );
        const snap = JSON.parse(
          await evaluate(
            client,
            `JSON.stringify((() => {
                document.querySelector('[data-nav-target="tts"]').click();
                const ttsOverflowX = document.documentElement.scrollWidth > window.innerWidth;
                document.querySelector('[data-nav-target="shortcuts"]').click();
                const shortcutsOverflowX = document.documentElement.scrollWidth > window.innerWidth;
                document.querySelector('[data-nav-target="usage"]').click();
                const usageOverflowX = document.documentElement.scrollWidth > window.innerWidth;
                document.querySelector('[data-nav-target="guide"]').click();
                const guideText = document.getElementById("guide-section").textContent;
                document.querySelector('[data-nav-target="ai"]').click();
                const aiClone = document.getElementById("ai-section").cloneNode(true);
                aiClone.querySelector("#test-result")?.remove();
                const aiText = aiClone.textContent;
                const hanInAi = (aiText.match(/[\\u4e00-\\u9fff]+/g) || []).join(" | ");
                const overflowX = ttsOverflowX || shortcutsOverflowX || usageOverflowX || document.documentElement.scrollWidth > window.innerWidth;
                return { guideText, hanInAi, overflowX };
              })())`,
          ),
        );
        expect(snap.guideText).toContain(check.expectedMenu);
        expect(snap.overflowX).toBe(false);
        if (check.expectNoHanInAi) {
          expect(snap.hanInAi).toBe("");
        }
      }

      expect(exceptions).toEqual([]);
    });

    test("options.html verifies unsaved-change badges/dots, discard controls, and site-rule auto-save hint", async () => {
      exceptions.length = 0;
      if (!client) throw new Error("CDP client not initialized");
      await client.send("Emulation.clearDeviceMetricsOverride");
      await client.navigate(`${baseUrl}/options.html`);
      await waitForValue(
        client,
        `(() => {
            const badge = document.getElementById("ext-version-badge");
            const navItems = document.querySelectorAll("[data-nav-target]");
            return (
              badge &&
              badge.textContent.trim() === "v0.6.0" &&
              navItems.length === 6 &&
              Boolean(document.getElementById("prefs-dirty-badge")) &&
              Boolean(document.getElementById("site-rules-autosave-hint"))
            );
          })()`,
        8000,
        "options dirty-state page ready",
      );

      const initial = JSON.parse(
        await evaluate(
          client,
          `JSON.stringify((() => {
              const badges = [
                "config-dirty-badge",
                "prefs-dirty-badge",
                "tts-dirty-badge",
                "shortcuts-dirty-badge",
              ];
              const dots = [
                "tab-ai-dirty-dot",
                "tab-preferences-dirty-dot",
                "tab-tts-dirty-dot",
                "tab-shortcuts-dirty-dot",
              ];
              const event = new Event("beforeunload", { cancelable: true });
              const dispatchResult = window.dispatchEvent(event);
              return {
                badgesHidden: badges.every((id) => document.getElementById(id).hidden),
                dotsHidden: dots.every((id) => document.getElementById(id).hidden),
                resetPrefsDisabled: document.getElementById("reset-prefs-btn").disabled,
                resetTtsDisabled: document.getElementById("reset-tts-btn").disabled,
                hint: document.getElementById("site-rules-autosave-hint").textContent.trim(),
                prefsAria: document.getElementById("tab-preferences").getAttribute("aria-label"),
                unloadPrevented: event.defaultPrevented,
                dispatchResult,
              };
            })())`,
        ),
      );
      expect(initial.badgesHidden).toBe(true);
      expect(initial.dotsHidden).toBe(true);
      expect(initial.resetPrefsDisabled).toBe(true);
      expect(initial.resetTtsDisabled).toBe(true);
      expect(initial.hint).toContain("名单修改立即保存");
      expect(initial.prefsAria).toBeNull();
      expect(initial.unloadPrevented).toBe(false);
      expect(initial.dispatchResult).toBe(true);

      const prefsDraft = JSON.parse(
        await evaluate(
          client,
          `JSON.stringify((() => {
              document.querySelector('[data-nav-target="preferences"]').click();
              document.getElementById("selection-mode-study").click();
              const event = new Event("beforeunload", { cancelable: true });
              window.dispatchEvent(event);
              return {
                badgeVisible: !document.getElementById("prefs-dirty-badge").hidden,
                dotVisible: !document.getElementById("tab-preferences-dirty-dot").hidden,
                resetEnabled: !document.getElementById("reset-prefs-btn").disabled,
                aria: document.getElementById("tab-preferences").getAttribute("aria-label"),
                studyChecked: document.getElementById("selection-mode-study").checked,
                unloadPrevented: event.defaultPrevented,
              };
            })())`,
        ),
      );
      expect(prefsDraft.badgeVisible).toBe(true);
      expect(prefsDraft.dotVisible).toBe(true);
      expect(prefsDraft.resetEnabled).toBe(true);
      expect(prefsDraft.aria).toContain("未保存修改");
      expect(prefsDraft.studyChecked).toBe(true);
      expect(prefsDraft.unloadPrevented).toBe(true);

      const prefsDiscarded = JSON.parse(
        await evaluate(
          client,
          `JSON.stringify((() => {
              document.getElementById("reset-prefs-btn").click();
              const event = new Event("beforeunload", { cancelable: true });
              window.dispatchEvent(event);
              return {
                badgeHidden: document.getElementById("prefs-dirty-badge").hidden,
                dotHidden: document.getElementById("tab-preferences-dirty-dot").hidden,
                resetDisabled: document.getElementById("reset-prefs-btn").disabled,
                fastChecked: document.getElementById("selection-mode-fast").checked,
                studyChecked: document.getElementById("selection-mode-study").checked,
                aria: document.getElementById("tab-preferences").getAttribute("aria-label"),
                unloadPrevented: event.defaultPrevented,
              };
            })())`,
        ),
      );
      expect(prefsDiscarded.badgeHidden).toBe(true);
      expect(prefsDiscarded.dotHidden).toBe(true);
      expect(prefsDiscarded.resetDisabled).toBe(true);
      expect(prefsDiscarded.fastChecked).toBe(true);
      expect(prefsDiscarded.studyChecked).toBe(false);
      expect(prefsDiscarded.aria).toBeNull();
      expect(prefsDiscarded.unloadPrevented).toBe(false);

      await evaluate(
        client,
        `(() => {
            document.getElementById("target-lang-picker-trigger").click();
            document.querySelector('#target-lang-picker [data-option-value="English"]').click();
            document.getElementById("save-prefs-btn").click();
            return true;
          })()`,
      );
      await waitForValue(
        client,
        `document.documentElement.lang === "en" &&
          document.getElementById("prefs-dirty-badge").hidden &&
          document.getElementById("tab-preferences-dirty-dot").hidden &&
          document.getElementById("reset-prefs-btn").disabled`,
        5000,
        "saved preferences clear dirty state and switch locale",
      );

      const afterSave = JSON.parse(
        await evaluate(
          client,
          `JSON.stringify((() => {
              return {
                hint: document.getElementById("site-rules-autosave-hint").textContent.trim(),
                badgeHidden: document.getElementById("prefs-dirty-badge").hidden,
                aria: document.getElementById("tab-preferences").getAttribute("aria-label"),
              };
            })())`,
        ),
      );
      expect(afterSave.hint).toContain("save immediately");
      expect(afterSave.badgeHidden).toBe(true);
      expect(afterSave.aria).toBeNull();

      await evaluate(
        client,
        `(() => {
            document.getElementById("site-allow-input").value = "docs.example.com";
            document.getElementById("site-allow-add-btn").click();
            return true;
          })()`,
      );
      await waitForValue(
        client,
        `chrome.storage.local.get({ autoTranslateAllowlist: [] }).then((r) =>
          (r.autoTranslateAllowlist || []).includes("docs.example.com") &&
          document.getElementById("site-allow-list").textContent.includes("docs.example.com") &&
          document.getElementById("prefs-dirty-badge").hidden
        )`,
        5000,
        "site rule auto-save without dirty state",
      );

      const ttsDraft = JSON.parse(
        await evaluate(
          client,
          `JSON.stringify((() => {
              document.querySelector('[data-nav-target="tts"]').click();
              const enabled = document.getElementById("tts-enabled-input");
              enabled.checked = true;
              enabled.dispatchEvent(new Event("change", { bubbles: true }));
              const speed = document.getElementById("tts-speed-125");
              speed.checked = true;
              speed.dispatchEvent(new Event("change", { bubbles: true }));
              return {
                badgeVisible: !document.getElementById("tts-dirty-badge").hidden,
                dotVisible: !document.getElementById("tab-tts-dirty-dot").hidden,
                resetEnabled: !document.getElementById("reset-tts-btn").disabled,
                aria: document.getElementById("tab-tts").getAttribute("aria-label"),
                panelVisible: !document.getElementById("tts-panel").hidden,
              };
            })())`,
        ),
      );
      expect(ttsDraft.badgeVisible).toBe(true);
      expect(ttsDraft.dotVisible).toBe(true);
      expect(ttsDraft.resetEnabled).toBe(true);
      expect(ttsDraft.aria).toContain("Unsaved changes");
      expect(ttsDraft.panelVisible).toBe(true);

      const ttsDiscarded = JSON.parse(
        await evaluate(
          client,
          `JSON.stringify((() => {
              document.getElementById("reset-tts-btn").click();
              return {
                badgeHidden: document.getElementById("tts-dirty-badge").hidden,
                dotHidden: document.getElementById("tab-tts-dirty-dot").hidden,
                resetDisabled: document.getElementById("reset-tts-btn").disabled,
                enabledChecked: document.getElementById("tts-enabled-input").checked,
                panelHidden: document.getElementById("tts-panel").hidden,
                speed100Checked: document.getElementById("tts-speed-100").checked,
                aria: document.getElementById("tab-tts").getAttribute("aria-label"),
              };
            })())`,
        ),
      );
      expect(ttsDiscarded.badgeHidden).toBe(true);
      expect(ttsDiscarded.dotHidden).toBe(true);
      expect(ttsDiscarded.resetDisabled).toBe(true);
      expect(ttsDiscarded.enabledChecked).toBe(false);
      expect(ttsDiscarded.panelHidden).toBe(true);
      expect(ttsDiscarded.speed100Checked).toBe(true);
      expect(ttsDiscarded.aria).toBeNull();

      const shortcutsDraft = JSON.parse(
        await evaluate(
          client,
          `JSON.stringify((() => {
              document.querySelector('[data-nav-target="shortcuts"]').click();
              const pageInput = document.getElementById("shortcut-page-input");
              pageInput.click();
              pageInput.dispatchEvent(
                new KeyboardEvent("keydown", {
                  code: "KeyM",
                  key: "m",
                  ctrlKey: true,
                  shiftKey: true,
                  bubbles: true,
                  cancelable: true,
                }),
              );
              const badgeVisible = !document.getElementById("shortcuts-dirty-badge").hidden;
              const dotVisible = !document.getElementById("tab-shortcuts-dirty-dot").hidden;
              const aria = document.getElementById("tab-shortcuts").getAttribute("aria-label");
              const recorded = pageInput.value;
              document.getElementById("reset-shortcuts-btn").click();
              return {
                badgeVisible,
                dotVisible,
                aria,
                recorded,
                resetBadgeHidden: document.getElementById("shortcuts-dirty-badge").hidden,
                resetDotHidden: document.getElementById("tab-shortcuts-dirty-dot").hidden,
                resetAria: document.getElementById("tab-shortcuts").getAttribute("aria-label"),
                resetValue: pageInput.value,
              };
            })())`,
        ),
      );
      expect(shortcutsDraft.badgeVisible).toBe(true);
      expect(shortcutsDraft.dotVisible).toBe(true);
      expect(shortcutsDraft.aria).toContain("Unsaved changes");
      expect(shortcutsDraft.recorded).toBe("Ctrl + Shift + M");
      expect(shortcutsDraft.resetBadgeHidden).toBe(true);
      expect(shortcutsDraft.resetDotHidden).toBe(true);
      expect(shortcutsDraft.resetAria).toBeNull();
      expect(shortcutsDraft.resetValue).toMatch(/^(Option|Alt) \+ P$/);

      const aiDraft = JSON.parse(
        await evaluate(
          client,
          `JSON.stringify((() => {
              document.querySelector('[data-nav-target="ai"]').click();
              const keyInput = document.getElementById("apikey-input");
              keyInput.value = "sk-dirty-browser";
              keyInput.dispatchEvent(new Event("input", { bubbles: true }));
              const badgeVisible = !document.getElementById("config-dirty-badge").hidden;
              const dotVisible = !document.getElementById("tab-ai-dirty-dot").hidden;
              const aria = document.getElementById("tab-ai").getAttribute("aria-label");
              document.getElementById("reset-config-btn").click();
              return {
                badgeVisible,
                dotVisible,
                aria,
                resetBadgeHidden: document.getElementById("config-dirty-badge").hidden,
                resetDotHidden: document.getElementById("tab-ai-dirty-dot").hidden,
                resetAria: document.getElementById("tab-ai").getAttribute("aria-label"),
                resetValue: keyInput.value,
              };
            })())`,
        ),
      );
      expect(aiDraft.badgeVisible).toBe(true);
      expect(aiDraft.dotVisible).toBe(true);
      expect(aiDraft.aria).toContain("Unsaved changes");
      expect(aiDraft.resetBadgeHidden).toBe(true);
      expect(aiDraft.resetDotHidden).toBe(true);
      expect(aiDraft.resetAria).toBeNull();
      expect(aiDraft.resetValue).toBe("sk-test-minimax");

      expect(exceptions).toEqual([]);
    });

    test("background.js executes @earendil-works/pi-ai, IndexedDB cache, usage stats, study mode, and TTS inside Chrome V8", async () => {
      exceptions.length = 0;
      if (!client) throw new Error("CDP client not initialized");
      await client.navigate(`${baseUrl}/bg.html`);
      await waitForValue(
        client,
        `typeof window.__hasMessageListeners === "function" && window.__hasMessageListeners()`,
        5000,
        "background bundle ready",
      );
      const bgResult = await evaluate(
        client,
        `window.__triggerMessage({
            type: "TEST_CONNECTION",
            targetLang: "Simplified Chinese",
            aiConfig: {
              provider: "custom-openai",
              model: "cdp-fast-model",
              apiKey: "sk-cdp-secret",
              baseUrl: ${JSON.stringify(`${baseUrl}/mock-openai/v1`)}
            }
          })`,
      );
      expect(bgResult.ok).toBe(true);
      expect(bgResult.sample).toBe("你好，世界！");
      expect(bgResult.thinkingLevel).toBe("off");
      expect(bgResult.api).toBe("openai-completions");

      const bgEnErr = await evaluate(
        client,
        `window.__triggerMessage({
            type: "TEST_CONNECTION",
            targetLang: "Simplified Chinese",
            locale: "en",
            aiConfig: {
              provider: "deepseek",
              model: "deepseek-flash",
              apiKey: "",
              baseUrl: ""
            }
          })`,
      );
      expect(bgEnErr.ok).toBe(false);
      expect(bgEnErr.error).toContain(
        "Please enter an API Key for provider deepseek",
      );

      // Verify real built background.js executes LIST_MODELS against local mock OpenAI endpoint inside Chrome V8.
      const bgListModels = await evaluate(
        client,
        `window.__triggerMessage({
            type: "LIST_MODELS",
            locale: "en",
            aiConfig: {
              provider: "custom-openai",
              apiKey: "sk-cdp-secret",
              baseUrl: ${JSON.stringify(`${baseUrl}/mock-openai/v1`)}
            }
          })`,
      );
      expect(bgListModels.ok).toBe(true);
      expect(bgListModels.models.map((m: any) => m.id)).toEqual([
        "cdp-live-model-v2",
      ]);

      // Verify real IndexedDB persistent cache survives full page/SW reload inside Chrome V8.
      await evaluate(
        client,
        `window.__triggerMessage({
            type: "CLEAR_CACHE"
          })`,
      );
      const persistConfig = {
        provider: "custom-openai",
        model: "cdp-persist-model",
        apiKey: "sk-cdp-secret",
        baseUrl: `${baseUrl}/mock-openai/v1`,
        customThinkingMode: "auto",
        targetLang: "Simplified Chinese",
      };
      const persistedStore = JSON.stringify(persistConfig);
      await evaluate(client, `chrome.storage.local.set(${persistedStore})`);
      const firstTranslate = await evaluate(
        client,
        `window.__triggerMessage({
            type: "TRANSLATE_BATCH",
            texts: ["Hello persistent cache"]
          })`,
      );
      expect(firstTranslate.ok).toBe(true);
      await Bun.sleep(100);
      const stats1 = await evaluate(
        client,
        `window.__triggerMessage({ type: "GET_CACHE_STATS" })`,
      );
      expect(stats1.persistentAvailable).toBe(true);
      expect(stats1.persistentCount).toBeGreaterThanOrEqual(1);

      // Offline dictionary asset loads inside the real Chrome MV3 background bundle
      // and resolves hits without cache writes or upstream usage.
      const dictResult = await evaluate(
        client,
        `window.__triggerMessage({
            type: "TRANSLATE_BATCH",
            texts: ["Settings", "Docs", "Management"]
          })`,
      );
      expect(dictResult.ok).toBe(true);
      expect(dictResult.translations).toEqual(["设置", "文档", "管理"]);
      expect(dictResult.meta.dictionaryHits).toBe(3);
      expect(dictResult.meta.cacheHits).toBe(0);

      // Verify GET_USAGE_STATS & CLEAR_USAGE_STATS recorded actual TRANSLATE_BATCH SSE usage inside Chrome V8.
      const usageStats = await evaluate(
        client,
        `window.__triggerMessage({ type: "GET_USAGE_STATS" })`,
      );
      expect(usageStats.ok).toBe(true);
      expect(usageStats.days.length).toBe(7);
      expect(usageStats.totals.requests).toBe(1);
      expect(usageStats.totals.totalTokens).toBe(150);
      expect(usageStats.totals.input).toBe(120);
      expect(usageStats.totals.output).toBe(30);
      const clearedUsage = await evaluate(
        client,
        `window.__triggerMessage({ type: "CLEAR_USAGE_STATS" })`,
      );
      expect(clearedUsage.ok).toBe(true);
      expect(clearedUsage.totals.totalTokens).toBe(0);

      // Reload /bg.html to simulate Chrome MV3 Service Worker eviction (fresh L1 memory cache).
      await client.navigate(`${baseUrl}/bg.html`);
      await waitForValue(
        client,
        `typeof window.__hasMessageListeners === "function" && window.__hasMessageListeners()`,
        5000,
        "reloaded background bundle ready",
      );
      await evaluate(client, `chrome.storage.local.set(${persistedStore})`);
      const lookupAfterReload = await evaluate(
        client,
        `window.__triggerMessage({
            type: "CACHE_LOOKUP",
            texts: ["Hello persistent cache", "Uncached line"]
          })`,
      );
      expect(lookupAfterReload.ok).toBe(true);
      expect(lookupAfterReload.hits).toEqual(["你好，世界！", null]);
      expect(lookupAfterReload.cacheHits).toBe(1);

      const cleared = await evaluate(
        client,
        `window.__triggerMessage({ type: "CLEAR_CACHE" })`,
      );
      expect(cleared.ok).toBe(true);
      const statsAfterClear = await evaluate(
        client,
        `window.__triggerMessage({ type: "GET_CACHE_STATS" })`,
      );
      expect(statsAfterClear.persistentCount).toBe(0);

      // Verify real built background.js runs TRANSLATE_SELECTION_STUDY for rich and simple words.
      const bgStudyRich = await evaluate(
        client,
        `window.__triggerMessage({ type: "TRANSLATE_SELECTION_STUDY", text: "ubiquitous" })`,
      );
      expect(bgStudyRich.ok).toBe(true);
      expect(bgStudyRich.translation).toBe("无处不在的");
      expect(bgStudyRich.study?.phonetic).toBe("/juːˈbɪkwɪtəs/");
      expect(bgStudyRich.study?.sections.length).toBe(5);
      expect(bgStudyRich.study?.sections[0].label).toBe("构词");

      const bgStudySimple = await evaluate(
        client,
        `window.__triggerMessage({ type: "TRANSLATE_SELECTION_STUDY", text: "apple" })`,
      );
      expect(bgStudySimple.ok).toBe(true);
      expect(bgStudySimple.translation).toBe("苹果");
      expect(bgStudySimple.study).toBeNull();

      const bgStudyCtxA = await evaluate(
        client,
        `window.__triggerMessage({ type: "TRANSLATE_SELECTION_STUDY", text: "forsook", context: "He forsook the old habit quietly." })`,
      );
      expect(bgStudyCtxA.ok).toBe(true);
      expect(bgStudyCtxA.study?.pos).toBe("v. → forsake");
      expect(bgStudyCtxA.study?.sections[0]?.text).toContain("结合上下文");
      expect(bgStudyCtxA.meta?.cacheHit).toBe(false);

      const bgStudyNoCtx = await evaluate(
        client,
        `window.__triggerMessage({ type: "TRANSLATE_SELECTION_STUDY", text: "forsook" })`,
      );
      expect(bgStudyNoCtx.ok).toBe(true);
      expect(bgStudyNoCtx.study?.sections[0]?.text).toBe("书面语动词过去式。");
      expect(bgStudyNoCtx.meta?.cacheHit).toBe(false);

      const bgStudyCtxARepeat = await evaluate(
        client,
        `window.__triggerMessage({ type: "TRANSLATE_SELECTION_STUDY", text: "forsook", context: "He forsook the old habit quietly." })`,
      );
      expect(bgStudyCtxARepeat.meta?.cacheHit).toBe(true);

      // Verify real built background.js executes /v1/audio/speech on SPEAK_TEXT & TEST_TTS, caches in IndexedDB, and clears on CLEAR_CACHE.
      const ttsStore = JSON.stringify({
        ...persistConfig,
        ttsEnabled: true,
        ttsBaseUrl: `${baseUrl}/mock-openai/v1`,
        ttsApiKey: "sk-cdp-tts",
        ttsModel: "tts-1",
        ttsVoice: "alloy",
      });
      await evaluate(client, `chrome.storage.local.set(${ttsStore})`);
      const bgSpeak1 = await evaluate(
        client,
        `window.__triggerMessage({ type: "SPEAK_TEXT", text: "forsook" })`,
      );
      expect(bgSpeak1.ok).toBe(true);
      expect(bgSpeak1.cacheHit).toBe(false);
      expect(bgSpeak1.audioBase64).toBe(SILENT_WAV_BASE64);
      await Bun.sleep(100);

      await client.navigate(`${baseUrl}/bg.html`);
      await waitForValue(
        client,
        `typeof window.__hasMessageListeners === "function" && window.__hasMessageListeners()`,
        5000,
        "reloaded background bundle for TTS cache",
      );
      await evaluate(client, `chrome.storage.local.set(${ttsStore})`);
      const bgSpeak2 = await evaluate(
        client,
        `window.__triggerMessage({ type: "SPEAK_TEXT", text: "forsook" })`,
      );
      expect(bgSpeak2.ok).toBe(true);
      expect(bgSpeak2.cacheHit).toBe(true);

      await evaluate(
        client,
        `window.__triggerMessage({ type: "CLEAR_CACHE" })`,
      );
      const bgSpeakAfterClear = await evaluate(
        client,
        `window.__triggerMessage({ type: "SPEAK_TEXT", text: "forsook" })`,
      );
      expect(bgSpeakAfterClear.ok).toBe(true);
      expect(bgSpeakAfterClear.cacheHit).toBe(false);

      const bgTestTts = await evaluate(
        client,
        `window.__triggerMessage({
            type: "TEST_TTS",
            locale: "en",
            ttsConfig: {
              ttsEnabled: false,
              ttsBaseUrl: ${JSON.stringify(`${baseUrl}/mock-openai/v1`)},
              ttsApiKey: "",
              ttsModel: "tts-1",
              ttsVoice: "alloy"
            }
          })`,
      );
      expect(bgTestTts.ok).toBe(true);
      expect(bgTestTts.cacheHit).toBe(false);

      const bgStudySentence = await evaluate(
        client,
        `window.__triggerMessage({ type: "TRANSLATE_SELECTION_STUDY", text: "Not only did the team ship on time, they also cut latency in half." })`,
      );
      expect(bgStudySentence.ok).toBe(true);
      expect(bgStudySentence.translation).toBe(
        "团队不仅按时交付，还将延迟减半。",
      );
      expect(bgStudySentence.study?.hideTerm).toBe(true);
      expect(bgStudySentence.study?.sections.map((s: any) => s.label)).toEqual([
        "结构",
        "关键词",
      ]);

      expect(exceptions).toEqual([]);
    });
  },
);
