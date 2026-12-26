// Zero-dependency deterministic DOM stub skeleton for W06-W07 offline core tests.

export interface StubElement {
  readonly tagName: string;
  textContent: string;
  readonly children: StubElement[];
  readonly attributes: Map<string, string>;
  readonly dataset: Record<string, string>;
}

export interface StubDocument {
  readonly documentElement: StubElement;
  readonly head: StubElement;
  readonly body: StubElement;
  createElement(tagName: string): StubElement;
}

export function createDomStub(): StubDocument {
  throw new Error("Not implemented: tests/fixtures/dom-stub.ts#createDomStub");
}
