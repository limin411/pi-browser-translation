// Zero-dependency deterministic DOM stub for W06-W07 offline core tests.

export interface StubStyle {
  setProperty(name: string, value: string): void;
  getPropertyValue(name: string): string;
  removeProperty(name: string): string;
}

export interface StubClassList {
  add(...names: string[]): void;
  remove(...names: string[]): void;
  contains(name: string): boolean;
  toggle(name: string, force?: boolean): boolean;
  readonly value: string;
  toString(): string;
}

export interface StubEvent {
  type: string;
  target?: any;
  currentTarget?: any;
  bubbles?: boolean;
  defaultPrevented?: boolean;
  preventDefault?: () => void;
  stopPropagation?: () => void;
}

export type StubListener =
  ((event: StubEvent) => void) | { handleEvent(event: StubEvent): void };

export interface StubElement {
  readonly tagName: string;
  textContent: string;
  readonly children: StubElement[];
  readonly attributes: Map<string, string>;
  readonly dataset: Record<string, string>;
  readonly classList: StubClassList;
  readonly style: StubStyle;
  readonly ownerDocument: StubDocument | null;
  parentNode: StubElement | null;
  parentElement: StubElement | null;
  readonly firstChild: StubElement | null;
  readonly lastChild: StubElement | null;
  id: string;
  className: string;
  value: string;
  checked: boolean;
  hidden: boolean;
  selected: boolean;
  readonly options: StubElement[];
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  hasAttribute(name: string): boolean;
  removeAttribute(name: string): void;
  appendChild(child: StubElement): StubElement;
  removeChild(child: StubElement): StubElement;
  remove(): void;
  cloneNode(deep?: boolean): StubElement;
  matches(selector: string): boolean;
  closest(selector: string): StubElement | null;
  querySelector(selector: string): StubElement | null;
  querySelectorAll(selector: string): StubElement[];
  addEventListener(type: string, listener: StubListener): void;
  removeEventListener(type: string, listener: StubListener): void;
  dispatchEvent(event: StubEvent): boolean;
  click(): boolean;
}

export interface StubDocument {
  readonly documentElement: StubElement;
  readonly head: StubElement;
  readonly body: StubElement;
  readonly defaultView: Record<string, any>;
  readonly styleCalls: Array<{
    element: StubElement;
    hasNodeAtCall: string | null;
  }>;
  createElement(tagName: string): StubElement;
  getElementById(id: string): StubElement | null;
  querySelector(selector: string): StubElement | null;
  querySelectorAll(selector: string): StubElement[];
}

export interface DomStubOptions {
  getComputedStyle?: (element: StubElement) => {
    display?: string;
    visibility?: string;
    fontSize?: string;
    lineHeight?: string;
    [key: string]: unknown;
  };
}

interface ComplexSegment {
  compound: string;
  combinator: " " | ">" | null;
}

const selectorCache = new Map<string, ComplexSegment[][]>();

function splitSelectorList(selector: string): string[] {
  const groups: string[] = [];
  let current = "";
  let bracket = 0;
  let quote: string | null = null;
  for (let i = 0; i < selector.length; i += 1) {
    const ch = selector[i];
    if (quote) {
      current += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === "[") {
      bracket += 1;
      current += ch;
      continue;
    }
    if (ch === "]") {
      if (bracket > 0) bracket -= 1;
      current += ch;
      continue;
    }
    if (ch === "," && bracket === 0) {
      if (current.trim()) groups.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) groups.push(current.trim());
  return groups;
}

function parseComplexSelector(selector: string): ComplexSegment[] {
  const tokens: Array<{ type: "compound" | "combinator"; value: string }> = [];
  let i = 0;
  while (i < selector.length) {
    const ch = selector[i];
    if (/\s/.test(ch) || ch === ">") {
      let sawGt = false;
      while (
        i < selector.length &&
        (/\s/.test(selector[i]) || selector[i] === ">")
      ) {
        if (selector[i] === ">") sawGt = true;
        i += 1;
      }
      if (tokens.length > 0 && tokens[tokens.length - 1].type === "compound") {
        tokens.push({ type: "combinator", value: sawGt ? ">" : " " });
      }
      continue;
    }

    const start = i;
    let bracket = 0;
    let quote: string | null = null;
    while (i < selector.length) {
      const c = selector[i];
      if (quote) {
        if (c === quote) quote = null;
        i += 1;
        continue;
      }
      if (bracket > 0) {
        if (c === "'" || c === '"') quote = c;
        else if (c === "]") bracket -= 1;
        i += 1;
        continue;
      }
      if (c === "[") {
        bracket += 1;
        i += 1;
        continue;
      }
      if (c === "'" || c === '"') {
        quote = c;
        i += 1;
        continue;
      }
      if (/\s/.test(c) || c === ">") break;
      i += 1;
    }
    tokens.push({ type: "compound", value: selector.slice(start, i) });
  }

  const segments: ComplexSegment[] = [];
  let pendingCombinator: " " | ">" | null = null;
  for (const token of tokens) {
    if (token.type === "combinator") {
      pendingCombinator = token.value as " " | ">";
      continue;
    }
    segments.push({
      compound: token.value,
      combinator: segments.length === 0 ? null : (pendingCombinator ?? " "),
    });
    pendingCombinator = null;
  }
  return segments;
}

function getComplexSelectors(selector: string): ComplexSegment[][] {
  const cached = selectorCache.get(selector);
  if (cached) return cached;
  const parsed = splitSelectorList(selector)
    .map(parseComplexSelector)
    .filter((segments) => segments.length > 0);
  selectorCache.set(selector, parsed);
  return parsed;
}

function matchesAttribute(element: any, content: string): boolean {
  const trimmed = content.trim();
  const match =
    /^([^\s=\]]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\]]*)))?$/.exec(trimmed);
  if (!match) return false;
  const name = match[1].trim();
  const hasValue =
    match[2] !== undefined || match[3] !== undefined || match[4] !== undefined;
  if (!hasValue) {
    return Boolean(element.hasAttribute?.(name));
  }
  const expected =
    match[2] !== undefined
      ? match[2]
      : match[3] !== undefined
        ? match[3]
        : String(match[4] ?? "").trim();
  return element.getAttribute?.(name) === expected;
}

function matchesCompound(element: any, compound: string): boolean {
  const source = compound.trim();
  if (!source) return false;
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (ch === "*") {
      i += 1;
      continue;
    }
    if (ch === ".") {
      i += 1;
      const start = i;
      while (i < source.length && !".[#[:".includes(source[i])) i += 1;
      const cls = source.slice(start, i);
      if (!cls || !element.classList?.contains?.(cls)) return false;
      continue;
    }
    if (ch === "#") {
      i += 1;
      const start = i;
      while (i < source.length && !".[#[:".includes(source[i])) i += 1;
      const id = source.slice(start, i);
      if (!id || element.getAttribute?.("id") !== id) return false;
      continue;
    }
    if (ch === "[") {
      i += 1;
      const start = i;
      let quote: string | null = null;
      while (i < source.length) {
        const c = source[i];
        if (quote) {
          if (c === quote) quote = null;
          i += 1;
          continue;
        }
        if (c === "'" || c === '"') {
          quote = c;
          i += 1;
          continue;
        }
        if (c === "]") break;
        i += 1;
      }
      const content = source.slice(start, i);
      if (source[i] === "]") i += 1;
      if (!matchesAttribute(element, content)) return false;
      continue;
    }
    if (ch === ":") {
      if (source.startsWith(":not(", i)) {
        i += 5;
        const start = i;
        let depth = 1;
        let quote: string | null = null;
        while (i < source.length && depth > 0) {
          const c = source[i];
          if (quote) {
            if (c === quote) quote = null;
          } else if (c === "'" || c === '"') {
            quote = c;
          } else if (c === "(") {
            depth += 1;
          } else if (c === ")") {
            depth -= 1;
          }
          i += 1;
        }
        const inner = source.slice(start, depth === 0 ? i - 1 : i).trim();
        if (inner && matchesCompound(element, inner)) return false;
        continue;
      }
      return false;
    }
    const start = i;
    while (i < source.length && !".[#[:".includes(source[i])) i += 1;
    const tag = source.slice(start, i);
    if (!tag) return false;
    if (tag !== "*" && element.tagName !== tag.toUpperCase()) return false;
  }
  return true;
}

function matchesComplex(
  element: any,
  segments: ComplexSegment[],
  index: number,
): boolean {
  if (!element || index < 0) return false;
  if (!matchesCompound(element, segments[index].compound)) return false;
  if (index === 0) return true;
  const combinator = segments[index].combinator;
  if (combinator === ">") {
    return matchesComplex(element.parentElement, segments, index - 1);
  }
  let ancestor = element.parentElement;
  while (ancestor) {
    if (matchesComplex(ancestor, segments, index - 1)) return true;
    ancestor = ancestor.parentElement;
  }
  return false;
}

function matchesSelector(element: any, selector: string): boolean {
  if (!element || typeof selector !== "string" || !selector.trim()) {
    return false;
  }
  const complexList = getComplexSelectors(selector);
  for (const segments of complexList) {
    if (matchesComplex(element, segments, segments.length - 1)) return true;
  }
  return false;
}

function collectDescendants(element: StubElement, out: StubElement[]): void {
  for (const child of element.children) {
    out.push(child);
    collectDescendants(child, out);
  }
}

function collectAll(root: StubElement): StubElement[] {
  const out: StubElement[] = [root];
  collectDescendants(root, out);
  return out;
}

function toKebabCase(key: string): string {
  return key.replace(/[A-Z]/g, (match) => `-${match.toLowerCase()}`);
}

class StubElementImpl implements StubElement {
  readonly tagName: string;
  readonly children: StubElement[] = [];
  readonly attributes: Map<string, string> = new Map();
  readonly dataset: Record<string, string>;
  readonly classList: StubClassList;
  readonly style: StubStyle;
  readonly ownerDocument: StubDocument | null;
  parentNode: StubElement | null = null;
  parentElement: StubElement | null = null;
  private _text = "";
  private _value: string | undefined;
  private _checked: boolean | undefined;
  private _selected = false;
  private readonly _styleProps = new Map<string, string>();
  private readonly _listeners = new Map<string, StubListener[]>();

  constructor(tagName: string, ownerDocument: StubDocument | null) {
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = ownerDocument;

    this.dataset = new Proxy(
      {},
      {
        get: (_target, property) => {
          if (typeof property !== "string") return undefined;
          return (
            this.getAttribute(`data-${toKebabCase(property)}`) ?? undefined
          );
        },
        set: (_target, property, value) => {
          if (typeof property === "string") {
            this.setAttribute(`data-${toKebabCase(property)}`, String(value));
          }
          return true;
        },
        deleteProperty: (_target, property) => {
          if (typeof property === "string") {
            this.removeAttribute(`data-${toKebabCase(property)}`);
          }
          return true;
        },
        has: (_target, property) => {
          if (typeof property !== "string") return false;
          return this.hasAttribute(`data-${toKebabCase(property)}`);
        },
        ownKeys: () =>
          Array.from(this.attributes.keys())
            .filter((key) => key.startsWith("data-"))
            .map((key) =>
              key
                .slice(5)
                .replace(/-([a-z])/g, (_m, ch: string) => ch.toUpperCase()),
            ),
        getOwnPropertyDescriptor: () => ({
          enumerable: true,
          configurable: true,
        }),
      },
    );

    const element = this;
    this.classList = {
      add(...names: string[]) {
        const classes = getClassTokens(element);
        for (const name of names) {
          if (name && !classes.includes(name)) classes.push(name);
        }
        setClassTokens(element, classes);
      },
      remove(...names: string[]) {
        const removeSet = new Set(names.filter(Boolean));
        const classes = getClassTokens(element).filter(
          (name) => !removeSet.has(name),
        );
        setClassTokens(element, classes);
      },
      contains(name: string) {
        return getClassTokens(element).includes(name);
      },
      toggle(name: string, force?: boolean) {
        const exists = getClassTokens(element).includes(name);
        const shouldHave = force === undefined ? !exists : Boolean(force);
        if (shouldHave && !exists) this.add(name);
        if (!shouldHave && exists) this.remove(name);
        return shouldHave;
      },
      get value() {
        return element.getAttribute("class") ?? "";
      },
      set value(next: string) {
        element.setAttribute("class", String(next ?? ""));
      },
      toString() {
        return element.getAttribute("class") ?? "";
      },
    };

    this.style = {
      setProperty: (name: string, value: string) => {
        if (value === undefined || value === null || value === "") {
          this._styleProps.delete(String(name));
        } else {
          this._styleProps.set(String(name), String(value));
        }
      },
      getPropertyValue: (name: string) =>
        this._styleProps.get(String(name)) ?? "",
      removeProperty: (name: string) => {
        const key = String(name);
        const previous = this._styleProps.get(key) ?? "";
        this._styleProps.delete(key);
        return previous;
      },
    };
  }

  get textContent(): string {
    let out = this._text;
    for (const child of this.children) {
      out += child.textContent;
    }
    return out;
  }

  set textContent(value: string) {
    for (const child of this.children) {
      (child as any).parentNode = null;
      (child as any).parentElement = null;
    }
    this.children.length = 0;
    this._text = value === undefined || value === null ? "" : String(value);
  }

  get firstChild(): StubElement | null {
    return this.children[0] ?? null;
  }

  get lastChild(): StubElement | null {
    return this.children[this.children.length - 1] ?? null;
  }

  get id(): string {
    return this.getAttribute("id") ?? "";
  }

  set id(value: string) {
    this.setAttribute("id", String(value ?? ""));
  }

  get className(): string {
    return this.getAttribute("class") ?? "";
  }

  set className(value: string) {
    this.setAttribute("class", String(value ?? ""));
  }

  get value(): string {
    if (this.tagName === "SELECT") {
      if (this._value !== undefined) return this._value;
      const options = this.options;
      const selected = options.find((option) => option.selected);
      if (selected) return selected.value;
      return options.length > 0 ? options[0].value : "";
    }
    if (this._value !== undefined) return this._value;
    if (this.tagName === "OPTION") {
      return this.getAttribute("value") ?? this.textContent;
    }
    return this.getAttribute("value") ?? "";
  }

  set value(next: string) {
    const value = String(next ?? "");
    if (this.tagName === "SELECT") {
      this._value = value;
      for (const option of this.options) {
        (option as any)._selected = option.value === value;
      }
      return;
    }
    if (this.tagName === "OPTION") {
      this._value = value;
      this.setAttribute("value", value);
      return;
    }
    this._value = value;
  }

  get checked(): boolean {
    if (this._checked !== undefined) return this._checked;
    return this.hasAttribute("checked");
  }

  set checked(next: boolean) {
    const value = Boolean(next);
    if (
      value &&
      this.tagName === "INPUT" &&
      this.getAttribute("type") === "radio"
    ) {
      const name = this.getAttribute("name");
      if (name && this.ownerDocument) {
        const escaped = name.replace(/"/g, '\\"');
        const peers = this.ownerDocument.querySelectorAll(
          `input[name="${escaped}"]`,
        );
        for (const peer of peers) {
          if (peer !== (this as any)) {
            (peer as any)._checked = false;
          }
        }
      }
    }
    this._checked = value;
  }

  get hidden(): boolean {
    return this.hasAttribute("hidden");
  }

  set hidden(next: boolean) {
    if (next) this.setAttribute("hidden", "");
    else this.removeAttribute("hidden");
  }

  get selected(): boolean {
    return this._selected;
  }

  set selected(next: boolean) {
    this._selected = Boolean(next);
  }

  get options(): StubElement[] {
    if (this.tagName !== "SELECT") return [];
    const results: StubElement[] = [];
    for (const child of this.children) {
      if (child.tagName === "OPTION") {
        results.push(child);
      } else if (child.tagName === "OPTGROUP") {
        for (const sub of child.children) {
          if (sub.tagName === "OPTION") results.push(sub);
        }
      }
    }
    return results;
  }

  getAttribute(name: string): string | null {
    const key = String(name).toLowerCase();
    return this.attributes.has(key) ? this.attributes.get(key)! : null;
  }

  setAttribute(name: string, value: string): void {
    const key = String(name).toLowerCase();
    this.attributes.set(key, String(value));
  }

  hasAttribute(name: string): boolean {
    return this.attributes.has(String(name).toLowerCase());
  }

  removeAttribute(name: string): void {
    this.attributes.delete(String(name).toLowerCase());
  }

  appendChild(child: StubElement): StubElement {
    if (!child) throw new TypeError("appendChild requires a node");
    if (child.parentNode && child.parentNode !== this) {
      child.parentNode.removeChild(child);
    }
    (child as any).parentNode = this as any;
    (child as any).parentElement = this as any;
    if (!this.children.includes(child)) {
      this.children.push(child);
    }
    return child;
  }

  removeChild(child: StubElement): StubElement {
    const index = this.children.indexOf(child);
    if (index === -1) {
      throw new Error("removeChild: node is not a child of this element");
    }
    this.children.splice(index, 1);
    (child as any).parentNode = null;
    (child as any).parentElement = null;
    return child;
  }

  remove(): void {
    if (this.parentNode) {
      this.parentNode.removeChild(this);
    }
  }

  cloneNode(deep = false): StubElement {
    const clone = new StubElementImpl(this.tagName, this.ownerDocument);
    for (const [key, value] of this.attributes.entries()) {
      clone.attributes.set(key, value);
    }
    clone._text = this._text;
    clone._value = this._value;
    clone._checked = this._checked;
    clone._selected = this._selected;
    for (const [key, value] of this._styleProps.entries()) {
      clone._styleProps.set(key, value);
    }
    if (deep) {
      for (const child of this.children) {
        const childClone = child.cloneNode(true);
        clone.appendChild(childClone);
      }
    }
    return clone;
  }

  matches(selector: string): boolean {
    return matchesSelector(this, selector);
  }

  closest(selector: string): StubElement | null {
    let current: StubElement | null = this;
    while (current) {
      if (current.matches(selector)) return current;
      current = current.parentNode;
    }
    return null;
  }

  querySelector(selector: string): StubElement | null {
    const all: StubElement[] = [];
    collectDescendants(this, all);
    for (const element of all) {
      if (element.matches(selector)) return element;
    }
    return null;
  }

  querySelectorAll(selector: string): StubElement[] {
    const all: StubElement[] = [];
    collectDescendants(this, all);
    return all.filter((element) => element.matches(selector));
  }

  addEventListener(type: string, listener: StubListener): void {
    if (typeof listener !== "function" && !listener?.handleEvent) return;
    const key = String(type);
    const list = this._listeners.get(key) ?? [];
    if (!list.includes(listener)) list.push(listener);
    this._listeners.set(key, list);
  }

  removeEventListener(type: string, listener: StubListener): void {
    const key = String(type);
    const list = this._listeners.get(key);
    if (!list) return;
    const index = list.indexOf(listener);
    if (index !== -1) list.splice(index, 1);
  }

  dispatchEvent(event: StubEvent): boolean {
    const ev = event ?? ({ type: "" } as StubEvent);
    if (typeof ev.preventDefault !== "function") {
      ev.preventDefault = () => {
        ev.defaultPrevented = true;
      };
    }
    if (typeof ev.stopPropagation !== "function") {
      ev.stopPropagation = () => {
        (ev as any).__stopped = true;
      };
    }
    if (ev.target === undefined) ev.target = this;

    let current: StubElementImpl | null = this;
    while (current) {
      ev.currentTarget = current;
      const listeners = [...(current._listeners.get(ev.type) ?? [])];
      for (const listener of listeners) {
        if (typeof listener === "function") {
          listener.call(current, ev);
        } else if (listener && typeof listener.handleEvent === "function") {
          listener.handleEvent.call(listener, ev);
        }
      }
      if ((ev as any).__stopped || ev.bubbles === false) break;
      current = current.parentNode as StubElementImpl | null;
    }
    return !ev.defaultPrevented;
  }

  click(): boolean {
    if (this.tagName === "INPUT") {
      const type = this.getAttribute("type");
      if (type === "radio") {
        this.checked = true;
      } else if (type === "checkbox") {
        this.checked = !this.checked;
      }
    }
    return this.dispatchEvent({
      type: "click",
      target: this,
      currentTarget: this,
      bubbles: true,
      defaultPrevented: false,
    });
  }
}

function getClassTokens(element: StubElement): string[] {
  return (element.getAttribute("class") ?? "").split(/\s+/).filter(Boolean);
}

function setClassTokens(element: StubElement, tokens: string[]): void {
  const unique = Array.from(new Set(tokens.filter(Boolean)));
  if (unique.length === 0) {
    element.removeAttribute("class");
  } else {
    element.setAttribute("class", unique.join(" "));
  }
}

class StubDocumentImpl implements StubDocument {
  readonly documentElement: StubElement;
  readonly head: StubElement;
  readonly body: StubElement;
  readonly defaultView: Record<string, any>;
  readonly styleCalls: Array<{
    element: StubElement;
    hasNodeAtCall: string | null;
  }> = [];

  constructor(options: DomStubOptions = {}) {
    let currentImpl =
      options.getComputedStyle ??
      (() => ({
        display: "block",
        visibility: "visible",
        fontSize: "16px",
        lineHeight: "24px",
      }));

    const styleCalls = this.styleCalls;
    const defaultView: Record<string, any> = {};
    const viewListeners = new Map<string, Set<any>>();
    defaultView.addEventListener = (
      type: string,
      listener: any,
      opts?: any,
    ) => {
      if (typeof listener !== "function" && !listener?.handleEvent) return;
      if (opts?.signal?.aborted) return;
      let set = viewListeners.get(String(type));
      if (!set) {
        set = new Set();
        viewListeners.set(String(type), set);
      }
      if (set.has(listener)) return;
      set.add(listener);
      opts?.signal?.addEventListener?.(
        "abort",
        () => {
          set?.delete(listener);
        },
        { once: true },
      );
    };
    defaultView.removeEventListener = (type: string, listener: any) => {
      viewListeners.get(String(type))?.delete(listener);
    };
    defaultView.dispatchEvent = (event: any) => {
      const ev = event ?? { type: "" };
      if (typeof ev.preventDefault !== "function") {
        ev.preventDefault = () => {
          ev.defaultPrevented = true;
        };
      }
      if (ev.target === undefined) ev.target = defaultView;
      for (const listener of Array.from(
        viewListeners.get(String(ev.type)) ?? [],
      )) {
        if (typeof listener === "function") {
          listener.call(defaultView, ev);
        } else if (typeof listener?.handleEvent === "function") {
          listener.handleEvent.call(listener, ev);
        }
      }
      return !ev.defaultPrevented;
    };
    Object.defineProperty(defaultView, "getComputedStyle", {
      configurable: true,
      enumerable: true,
      get() {
        return (element: StubElement) => {
          styleCalls.push({
            element,
            hasNodeAtCall:
              element?.getAttribute?.("data-pi-trans-has-node") ?? null,
          });
          const computed = currentImpl(element) ?? {};
          return {
            display: "block",
            visibility: "visible",
            fontSize: "16px",
            lineHeight: "24px",
            ...computed,
          };
        };
      },
      set(fn: DomStubOptions["getComputedStyle"]) {
        if (typeof fn === "function") currentImpl = fn;
      },
    });
    this.defaultView = defaultView;

    const html = this.createElement("html");
    this.documentElement = html;
    const head = this.createElement("head");
    const body = this.createElement("body");
    html.appendChild(head);
    html.appendChild(body);
    this.head = head;
    this.body = body;
  }

  private readonly docListeners = new Map<string, Set<(event?: any) => void>>();

  addEventListener(type: string, handler: (event?: any) => void): void {
    let set = this.docListeners.get(type);
    if (!set) {
      set = new Set();
      this.docListeners.set(type, set);
    }
    set.add(handler);
  }

  removeEventListener(type: string, handler: (event?: any) => void): void {
    this.docListeners.get(type)?.delete(handler);
  }

  dispatchEvent(event: any): boolean {
    const set = this.docListeners.get(event?.type);
    if (set) {
      for (const handler of Array.from(set)) {
        handler(event);
      }
    }
    return true;
  }

  createDocumentFragment(): StubElement {
    return this.createElement("#fragment");
  }

  createElement(tagName: string): StubElement {
    return new StubElementImpl(String(tagName), this);
  }

  getElementById(id: string): StubElement | null {
    const target = String(id);
    for (const element of collectAll(this.documentElement)) {
      if (element.getAttribute("id") === target) return element;
    }
    return null;
  }

  querySelector(selector: string): StubElement | null {
    for (const element of collectAll(this.documentElement)) {
      if (matchesSelector(element, selector)) return element;
    }
    return null;
  }

  querySelectorAll(selector: string): StubElement[] {
    return collectAll(this.documentElement).filter((element) =>
      matchesSelector(element, selector),
    );
  }
}

export function createDomStub(options: DomStubOptions = {}): StubDocument {
  return new StubDocumentImpl(options);
}
