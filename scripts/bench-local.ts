import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { initContentApp } from "../extension/core/content-app.js";
import {
  collectTranslatableElements,
  createScanCache,
  extractTaggedBlock,
  shouldTranslateElement,
} from "../extension/core/dom-extractor.js";
import {
  createOfflineDictionary,
  DICTIONARY_ASSET_PATH,
} from "../extension/core/offline-dictionary.js";
import { DEFAULT_CONFIG } from "../extension/core/protocol.js";
import { createDomStub } from "../tests/fixtures/dom-stub.ts";

const REPO_ROOT = path.resolve(import.meta.dir, "..");
const DEFAULT_DICT_FILE = path.join(
  REPO_ROOT,
  "dist",
  "chrome",
  DICTIONARY_ASSET_PATH,
);

function buildSyntheticLargeDom(sectionCount = 120) {
  const doc = createDomStub({
    getComputedStyle: () => ({
      display: "block",
      visibility: "visible",
      fontSize: "16px",
      lineHeight: "24px",
      overflow: "visible",
      overflowX: "visible",
      overflowY: "visible",
      clip: "auto",
      clipPath: "none",
      width: "600px",
      height: "24px",
    }),
  });
  const main = doc.createElement("main");
  doc.body.appendChild(main);

  const nav = doc.createElement("nav");
  nav.setAttribute("aria-label", "Primary navigation");
  for (let i = 0; i < 8; i += 1) {
    const a = doc.createElement("a");
    a.setAttribute("href", `/nav-${i}`);
    a.textContent = `Menu item ${i}`;
    nav.appendChild(a);
  }
  doc.body.appendChild(nav);

  const breadcrumb = doc.createElement("div");
  breadcrumb.className = "breadcrumb";
  for (let i = 0; i < 4; i += 1) {
    const a = doc.createElement("a");
    a.setAttribute("href", `/crumb-${i}`);
    a.textContent = `Section ${i}`;
    breadcrumb.appendChild(a);
  }
  main.appendChild(breadcrumb);

  for (let s = 0; s < sectionCount; s += 1) {
    const section = doc.createElement("section");
    const h2 = doc.createElement("h2");
    h2.textContent = `Performance Guide Heading ${s}`;
    section.appendChild(h2);

    for (let p = 0; p < 3; p += 1) {
      const para = doc.createElement("p");
      para.textContent = `Paragraph ${s}.${p} explains how incremental DOM scanning avoids unnecessary work across nested containers.`;
      section.appendChild(para);
    }

    const card = doc.createElement("div");
    const leaf = doc.createElement("div");
    leaf.textContent = `Standalone SPA leaf card text number ${s} with enough length.`;
    card.appendChild(leaf);
    section.appendChild(card);

    const linkWrap = doc.createElement("div");
    const link = doc.createElement("a");
    link.setAttribute("href", `/docs/${s}`);
    link.textContent = `Read documentation ${s}`;
    linkWrap.appendChild(link);
    section.appendChild(linkWrap);

    const table = doc.createElement("table");
    for (let r = 0; r < 2; r += 1) {
      const tr = doc.createElement("tr");
      for (let c = 0; c < 3; c += 1) {
        const td = doc.createElement("td");
        td.textContent = `Table cell value ${s}-${r}-${c}`;
        tr.appendChild(td);
      }
      table.appendChild(tr);
    }
    section.appendChild(table);

    const hidden = doc.createElement("p");
    hidden.hidden = true;
    hidden.textContent = `Hidden paragraph ${s} should be ignored cleanly.`;
    section.appendChild(hidden);

    main.appendChild(section);
  }

  return doc;
}

async function benchDictionaryLoad(iterations = 5) {
  if (!existsSync(DEFAULT_DICT_FILE)) {
    return null;
  }
  const raw = readFileSync(DEFAULT_DICT_FILE, "utf8");
  const samples: number[] = [];
  let lookupHit = "";
  for (let i = 0; i < iterations; i += 1) {
    const dict = createOfflineDictionary({
      fetchText: async () => raw,
    });
    const t0 = performance.now();
    await dict.load();
    const t1 = performance.now();
    samples.push(t1 - t0);
    if (i === 0) {
      lookupHit = (await dict.lookup("Settings")) ?? "";
    }
  }
  const avg = samples.reduce((sum, n) => sum + n, 0) / samples.length;
  const min = Math.min(...samples);
  return {
    bytes: Buffer.byteLength(raw, "utf8"),
    avgMs: Number(avg.toFixed(2)),
    minMs: Number(min.toFixed(2)),
    lookupHit,
  };
}

function benchDomScan(sectionCount = 120) {
  const doc = buildSyntheticLargeDom(sectionCount);
  const scanCache = createScanCache();
  const t0 = performance.now();
  const elements = collectTranslatableElements(doc.body, { cache: scanCache });
  const t1 = performance.now();
  let accepted = 0;
  let extracted = 0;
  for (const el of elements) {
    if (
      shouldTranslateElement(el, {
        targetLang: "Simplified Chinese",
        cache: scanCache,
      })
    ) {
      accepted += 1;
      const block = extractTaggedBlock(el);
      if (block.sendText) extracted += 1;
    }
  }
  const t2 = performance.now();
  return {
    sectionCount,
    collected: elements.length,
    accepted,
    extracted,
    collectMs: Number((t1 - t0).toFixed(2)),
    filterExtractMs: Number((t2 - t1).toFixed(2)),
    totalMs: Number((t2 - t0).toFixed(2)),
  };
}

async function benchIdleStartupIpc() {
  const doc = createDomStub();
  doc.defaultView.location = { hostname: "example.com" };
  const sent: Array<{ type: string; bytes: number }> = [];
  const adapter = {
    storage: {
      async get(defaults: Record<string, unknown>) {
        return { ...defaults, ...DEFAULT_CONFIG };
      },
      onChanged() {
        return () => {};
      },
    },
    messaging: {
      async sendToBackground(message: Record<string, unknown>) {
        const bytes = Buffer.byteLength(JSON.stringify(message), "utf8");
        sent.push({ type: String(message?.type ?? ""), bytes });
        if (message?.type === "GET_CONTENT_COPY") {
          return { ok: true, messages: {}, styles: "" };
        }
        return { ok: true };
      },
      onMessage() {
        return () => {};
      },
    },
  };
  const app = initContentApp(adapter, doc);
  await app.ready;
  app.destroy();
  return {
    messageCount: sent.length,
    messages: sent,
  };
}

function measureBundles(target = "chrome") {
  const base = path.join(REPO_ROOT, "dist", target);
  const files = [
    "content.js",
    "options.js",
    "background.js",
    DICTIONARY_ASSET_PATH,
  ];
  const out: Record<string, { raw: number; gzip: number }> = {};
  for (const rel of files) {
    const full = path.join(base, rel);
    if (!existsSync(full)) continue;
    const buf = readFileSync(full);
    out[rel] = {
      raw: buf.length,
      gzip: gzipSync(buf).length,
    };
  }
  return out;
}

const dict = await benchDictionaryLoad();
const domScan = benchDomScan();
const idleIpc = await benchIdleStartupIpc();
const bundles = measureBundles("chrome");

console.log(
  JSON.stringify(
    {
      timestamp: new Date().toISOString(),
      dictionary: dict,
      domScan,
      idleStartupIpc: idleIpc,
      bundlesChrome: bundles,
    },
    null,
    2,
  ),
);
