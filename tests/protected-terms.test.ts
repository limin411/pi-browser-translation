import { describe, expect, test } from "bun:test";
import {
  isProtectedTermText,
  PROTECTED_TERMS,
  splitProtectedTerms,
} from "../extension/core/protected-terms.js";
import { buildSystemPrompt } from "../extension/core/protocol.js";

describe("protected brand and product terms", () => {
  test("recognizes standalone protected terms case-insensitively with normalized whitespace", () => {
    expect(PROTECTED_TERMS).toContain("Docker Hub");
    expect(PROTECTED_TERMS).toContain("Docker Desktop");
    expect(PROTECTED_TERMS).toContain("Kubernetes");
    expect(isProtectedTermText("Docker")).toBe(true);
    expect(isProtectedTermText("  docker   hub  ")).toBe(true);
    expect(isProtectedTermText("Docker Desktop")).toBe(true);
    expect(isProtectedTermText("Kubernetes")).toBe(true);
    expect(isProtectedTermText("sbx")).toBe(true);
    expect(isProtectedTermText("pi")).toBe(true);
    expect(isProtectedTermText("pipeline")).toBe(false);
    expect(isProtectedTermText("dockerized")).toBe(false);
  });

  test("splits mixed text while preserving protected terms and original casing", () => {
    expect(splitProtectedTerms("Search Docker Hub on Kubernetes")).toEqual([
      { text: "Search ", protected: false },
      { text: "Docker Hub", protected: true },
      { text: " on ", protected: false },
      { text: "Kubernetes", protected: true },
    ]);
    expect(splitProtectedTerms("pipeline")).toEqual([
      { text: "pipeline", protected: false },
    ]);
    expect(splitProtectedTerms("sbx/pi tools")).toEqual([
      { text: "sbx", protected: true },
      { text: "/", protected: false },
      { text: "pi", protected: true },
      { text: " tools", protected: false },
    ]);
  });

  test("translation system prompt instructs the model to keep protected terms intact", () => {
    const prompt = buildSystemPrompt("Simplified Chinese");
    expect(prompt).toContain("Docker Hub");
    expect(prompt).toContain("Docker Desktop");
    expect(prompt).toContain("Kubernetes");
    expect(prompt).toContain("keep them exactly as written");
  });
});
