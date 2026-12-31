/**
 * DOM จำลองขนาดเล็กสำหรับเทสต์คอมโพเนนต์ (FIX-251) — ใช้ในเทสต์เท่านั้น
 *
 * repo นี้ไม่มี jsdom/testing-library และ renderToStaticMarkup พิมพ์หรือกดไม่ได้ แต่กติกาแก้บิล เช่น
 * "เน็ตหลุดแล้วกดซ้ำต้องใช้รหัสคำสั่งเดิม" ต้องลองกับหน้าต่างจริง · มีเท่าที่ react-dom 18 ใช้ ไม่ใช่เบราว์เซอร์เต็มตัว
 * (ไม่มี layout, CSS, และ innerHTML)
 *
 * ต้อง import ไฟล์นี้เป็นบรรทัดแรกของเทสต์ — react-dom และ react-query ดู window/document ตอนโหลดโมดูล
 */
import type { ReactElement } from 'react';

type Handler = ((e: MiniEvent) => void) | { handleEvent: (e: MiniEvent) => void };
interface Listener { type: string; fn: Handler; capture: boolean }

export class MiniEvent {
  bubbles = true;
  cancelable = true;
  defaultPrevented = false;
  target: MiniNode | null = null;
  currentTarget: unknown = null;
  eventPhase = 0;
  isTrusted = true;
  timeStamp = Date.now();
  key?: string;
  shiftKey = false;
  stopped = false;

  constructor(readonly type: string, init: Partial<Pick<MiniEvent, 'bubbles' | 'cancelable' | 'key' | 'shiftKey'>> = {}) {
    Object.assign(this, init);
  }

  preventDefault() { if (this.cancelable) this.defaultPrevented = true; }
  stopPropagation() { this.stopped = true; }
  stopImmediatePropagation() { this.stopped = true; }
}

class Target {
  listeners: Listener[] = [];

  addEventListener(type: string, fn: Handler | null, options?: boolean | { capture?: boolean }) {
    const capture = typeof options === 'boolean' ? options : options?.capture ?? false;
    if (!fn || this.listeners.some((l) => l.type === type && l.fn === fn && l.capture === capture)) return;
    this.listeners.push({ type, fn, capture });
  }

  removeEventListener(type: string, fn: Handler | null, options?: boolean | { capture?: boolean }) {
    const capture = typeof options === 'boolean' ? options : options?.capture ?? false;
    this.listeners = this.listeners.filter((l) => !(l.type === type && l.fn === fn && l.capture === capture));
  }

  run(event: MiniEvent, capture: boolean) {
    for (const l of [...this.listeners]) {
      if (l.type !== event.type || l.capture !== capture) continue;
      event.currentTarget = this;
      if (typeof l.fn === 'function') l.fn(event); else l.fn.handleEvent(event);
    }
  }
}

const windowTarget = new Target();

export class MiniNode extends Target {
  parentNode: MiniNode | null = null;
  childNodes: MiniNode[] = [];
  nodeValue: string | null = null;

  constructor(readonly nodeType: number, readonly nodeName: string) { super(); }

  get ownerDocument() { return miniDocument; }
  get parentElement(): MiniElement | null { return this.parentNode instanceof MiniElement ? this.parentNode : null; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] ?? null; }
  get nextSibling() {
    const all = this.parentNode?.childNodes ?? [];
    return all[all.indexOf(this) + 1] ?? null;
  }
  get isConnected() { return miniDocument.contains(this); }

  appendChild<T extends MiniNode>(child: T) { return this.insertBefore(child, null); }

  insertBefore<T extends MiniNode>(child: T, before: MiniNode | null) {
    child.parentNode?.removeChild(child);
    const at = before ? this.childNodes.indexOf(before) : this.childNodes.length;
    this.childNodes.splice(at < 0 ? this.childNodes.length : at, 0, child);
    child.parentNode = this;
    return child;
  }

  removeChild<T extends MiniNode>(child: T) {
    const at = this.childNodes.indexOf(child);
    if (at < 0) throw new Error('removeChild: ไม่ใช่ลูกของ node นี้');
    if (miniDocument.activeElement && child.contains(miniDocument.activeElement)) miniDocument.activeElement = null;
    this.childNodes.splice(at, 1);
    child.parentNode = null;
    return child;
  }

  contains(other: MiniNode | null): boolean {
    for (let n: MiniNode | null = other; n; n = n.parentNode) if (n === this) return true;
    return false;
  }

  get textContent(): string {
    return this.nodeType === 3 ? this.nodeValue ?? '' : this.nodeType === 8 ? '' : this.childNodes.map((c) => c.textContent).join('');
  }

  set textContent(text: string) {
    if (this.nodeType === 3) { this.nodeValue = text; return; }
    for (const c of [...this.childNodes]) this.removeChild(c);
    if (text) this.appendChild(miniDocument.createTextNode(text));
  }

  dispatchEvent(event: MiniEvent) {
    const path: Target[] = [];
    for (let n: MiniNode | null = this; n; n = n.parentNode) path.push(n);
    path.push(windowTarget);
    event.target = this;
    for (const t of [...path].reverse()) { if (event.stopped) break; t.run(event, true); }
    for (const t of event.bubbles ? path : path.slice(0, 1)) { if (event.stopped) break; t.run(event, false); }
    return !event.defaultPrevented;
  }
}

// ─── ตัวเลือก: tag .class #id [attr] [attr="v"] :not(…) · เว้นวรรค = ลูกหลาน · จุลภาค = อย่างใดอย่างหนึ่ง ──────

const TOKEN = /\*|[a-zA-Z][\w-]*|\.[\w-]+|#[\w:-]+|\[[^\]]+\]|:not\((?:[^()]|\([^)]*\))*\)|:disabled/g;

function matchesOne(el: MiniElement, compound: string): boolean {
  const tokens = compound.match(TOKEN) ?? [];
  if (tokens.join('') !== compound) throw new Error(`ตัวเลือกนี้ DOM จำลองยังไม่รองรับ: ${compound}`);
  return tokens.every((t) => (t === '*' ? true
    : t[0] === '.' ? el.className.split(/\s+/).includes(t.slice(1))
      : t[0] === '#' ? el.id === t.slice(1)
        : t[0] === '[' ? matchesAttribute(el, t.slice(1, -1))
          : t.startsWith(':not(') ? !el.matches(t.slice(5, -1))
            : t === ':disabled' ? el.disabled
              : el.tagName.toLowerCase() === t.toLowerCase()));
}

function matchesAttribute(el: MiniElement, body: string) {
  const [, name, value] = /^([\w-]+)(?:="?(.*?)"?)?$/.exec(body) ?? [];
  return value === undefined ? el.hasAttribute(name) : el.getAttribute(name) === value;
}

const splitOutside = (text: string, separator: RegExp) => {
  const parts: string[] = [''];
  let depth = 0;
  for (const c of text) {
    if (c === '[' || c === '(') depth += 1;
    if (c === ']' || c === ')') depth -= 1;
    if (depth === 0 && separator.test(c)) parts.push(''); else parts[parts.length - 1] += c;
  }
  return parts.map((p) => p.trim()).filter(Boolean);
};

export class MiniElement extends MiniNode {
  attributes = new Map<string, string>();
  style: Record<string, unknown> = {
    setProperty(this: Record<string, unknown>, name: string, value: string) { this[name] = value; },
  };
  onclick: unknown = null;
  selectionStart = 0;
  selectionEnd = 0;

  constructor(tag: string, readonly namespaceURI = 'http://www.w3.org/1999/xhtml') {
    super(1, namespaceURI.endsWith('xhtml') ? tag.toUpperCase() : tag);
  }

  get tagName() { return this.nodeName; }
  get className() { return this.getAttribute('class') ?? ''; }
  get id() { return this.getAttribute('id') ?? ''; }
  get name() { return this.getAttribute('name') ?? ''; }
  set name(v: string) { this.setAttribute('name', v); }
  get type() { return this.getAttribute('type') ?? (this.tagName === 'BUTTON' ? 'submit' : 'text'); }
  get disabled() { return this.hasAttribute('disabled'); }
  get children() { return this.childNodes.filter((c): c is MiniElement => c instanceof MiniElement); }

  getAttribute(name: string) { return this.attributes.get(name) ?? null; }
  setAttribute(name: string, value: string) { this.attributes.set(name, String(value)); }
  removeAttribute(name: string) { this.attributes.delete(name); }
  hasAttribute(name: string) { return this.attributes.has(name); }

  matches(selector: string): boolean {
    return splitOutside(selector, /,/).some((one) => {
      const parts = splitOutside(one, /\s/);
      if (!matchesOne(this, parts[parts.length - 1])) return false;
      let up = this.parentElement;
      for (let i = parts.length - 2; i >= 0; i -= 1) {
        while (up && !matchesOne(up, parts[i])) up = up.parentElement;
        if (!up) return false;
        up = up.parentElement;
      }
      return true;
    });
  }

  closest(selector: string): MiniElement | null {
    for (let n: MiniElement | null = this; n; n = n.parentElement) if (n.matches(selector)) return n;
    return null;
  }

  querySelectorAll(selector: string): MiniElement[] {
    return this.children.flatMap((c) => [...(c.matches(selector) ? [c] : []), ...c.querySelectorAll(selector)]);
  }

  querySelector(selector: string) { return this.querySelectorAll(selector)[0] ?? null; }

  focus() {
    if (this.disabled || miniDocument.activeElement === this) return;
    miniDocument.activeElement?.blur();
    miniDocument.activeElement = this;
    this.dispatchEvent(new MiniEvent('focus', { bubbles: false }));
    this.dispatchEvent(new MiniEvent('focusin'));
  }

  blur() {
    if (miniDocument.activeElement !== this) return;
    miniDocument.activeElement = null;
    this.dispatchEvent(new MiniEvent('blur', { bubbles: false }));
    this.dispatchEvent(new MiniEvent('focusout'));
  }

  scrollIntoView() { /* ไม่มี layout */ }
  setSelectionRange(start: number, end: number) { this.selectionStart = start; this.selectionEnd = end; }
}

// react-dom จับการพิมพ์ผ่าน getter/setter ของ value/checked บน prototype — ต้องเป็นคลาสแยกเหมือนเบราว์เซอร์
class MiniInput extends MiniElement {
  private text = '';
  private on = false;
  defaultValue = '';
  defaultChecked = false;
  get value() { return this.type === 'checkbox' || this.type === 'radio' ? this.getAttribute('value') ?? 'on' : this.text; }
  set value(v: string) {
    if (this.type === 'checkbox' || this.type === 'radio') this.setAttribute('value', String(v)); else this.text = String(v);
  }
  get checked() { return this.on; }
  set checked(v: boolean) { this.on = v; }
}

class MiniTextArea extends MiniElement {
  private text: string | null = null;
  get value() { return this.text ?? this.textContent; }
  set value(v: string) { this.text = String(v); }
  get defaultValue() { return this.textContent; }
  set defaultValue(v: string) { this.textContent = v; }
}

class MiniOption extends MiniElement {
  selected = false;
  defaultSelected = false;
  get value() { return this.getAttribute('value') ?? this.textContent; }
  set value(v: string) { this.setAttribute('value', v); }
}

class MiniSelect extends MiniElement {
  multiple = false;
  get options() { return this.querySelectorAll('option') as MiniOption[]; }
  get value() { return (this.options.find((o) => o.selected) ?? this.options[0])?.value ?? ''; }
  set value(v: string) { for (const o of this.options) o.selected = o.value === v; }
}

const TAGS: Record<string, new (tag: string) => MiniElement> = {
  input: MiniInput, textarea: MiniTextArea, select: MiniSelect, option: MiniOption,
};

class MiniDocument extends MiniNode {
  activeElement: MiniElement | null = null;
  documentElement!: MiniElement;
  head!: MiniElement;
  body!: MiniElement;
  visibilityState = 'visible';
  oninput = null;   // react-dom ถามว่าเบราว์เซอร์รู้จัก event นี้ไหม

  constructor() { super(9, '#document'); }

  get defaultView() { return globalThis; }
  createElement(tag: string) { return new (TAGS[tag.toLowerCase()] ?? MiniElement)(tag); }
  createElementNS(ns: string, tag: string) { return new MiniElement(tag, ns); }
  createTextNode(text: string) { const n = new MiniNode(3, '#text'); n.nodeValue = text; return n; }
  createComment(text: string) { const n = new MiniNode(8, '#comment'); n.nodeValue = text; return n; }
  querySelectorAll(selector: string) { return this.documentElement.querySelectorAll(selector); }
  querySelector(selector: string) { return this.documentElement.querySelector(selector); }
  getElementById(id: string) { return this.querySelector(`[id="${id}"]`); }
  hasFocus() { return true; }
}

const miniDocument = new MiniDocument();
miniDocument.documentElement = miniDocument.appendChild(miniDocument.createElement('html'));
miniDocument.head = miniDocument.documentElement.appendChild(miniDocument.createElement('head'));
miniDocument.body = miniDocument.documentElement.appendChild(miniDocument.createElement('body'));

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, String(v)); },
    removeItem: (k: string) => { data.delete(k); },
    clear: () => data.clear(),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() { return data.size; },
  };
}

const globals: Record<string, unknown> = {
  window: globalThis,
  document: miniDocument,
  localStorage: memoryStorage(),
  sessionStorage: memoryStorage(),
  innerWidth: 1024,
  location: { href: 'http://localhost/', origin: 'http://localhost', protocol: 'http:', host: 'localhost', hostname: 'localhost', pathname: '/', search: '', hash: '' },
  addEventListener: windowTarget.addEventListener.bind(windowTarget),
  removeEventListener: windowTarget.removeEventListener.bind(windowTarget),
  requestAnimationFrame: (fn: (t: number) => void) => setTimeout(() => fn(Date.now()), 0),
  cancelAnimationFrame: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
  Node: MiniNode,
  HTMLElement: MiniElement,
  HTMLInputElement: MiniInput,
  HTMLTextAreaElement: MiniTextArea,
  HTMLSelectElement: MiniSelect,
  HTMLIFrameElement: class {},
  IS_REACT_ACT_ENVIRONMENT: true,
};
for (const [name, value] of Object.entries(globals)) {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}

// ─── ตัวช่วยของเทสต์ ─────────────────────────────────────────────────────────

const pause = () => new Promise<void>((done) => { setTimeout(done, 0); });

/** รอให้คำขอจำลองและ react-query ส่งผลกลับมาถึงหน้าจอ */
export async function settle(rounds = 4) {
  const { act } = await import('react');
  for (let i = 0; i < rounds; i += 1) await act(async () => { await pause(); });
}

export interface Mounted {
  root: MiniElement;
  /** ข้อความที่เห็นทั้งหมด (ช่องว่างติดกันยุบเหลือหนึ่ง) */
  text: () => string;
  unmount: () => Promise<void>;
}

export async function mount(ui: ReactElement): Promise<Mounted> {
  const [{ act }, { createRoot }] = await Promise.all([import('react'), import('react-dom/client')]);
  const container = miniDocument.body.appendChild(miniDocument.createElement('div'));
  const root = createRoot(container as unknown as Element);
  await act(async () => { root.render(ui); });
  await settle();
  return {
    root: container,
    text: () => container.textContent.replace(/\s+/g, ' ').trim(),
    unmount: async () => {
      await act(async () => { root.unmount(); });
      miniDocument.body.removeChild(container);
    },
  };
}

/** ช่องกรอกตามป้ายชื่อ: <label for>, <label> ครอบ, aria-labelledby หรือ aria-label — แบบที่โปรแกรมอ่านหน้าจอใช้ */
export function field(root: MiniElement, label: string): MiniElement {
  const named = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim().startsWith(label);
  const controls = root.querySelectorAll('input, select, textarea');
  const hit = controls.find((c) => {
    if (named(c.getAttribute('aria-label'))) return true;
    const by = c.getAttribute('aria-labelledby');
    if (by && named(by.split(/\s+/).map((id) => miniDocument.getElementById(id)?.textContent ?? '').join(' '))) return true;
    const label4 = root.querySelectorAll('label').find((l) => l.getAttribute('for') === c.getAttribute('id') && c.hasAttribute('id'));
    return named(label4?.textContent) || named(c.closest('label')?.textContent);
  });
  if (!hit) throw new Error(`ไม่พบช่อง "${label}"`);
  return hit;
}

/** ปุ่ม/ลิงก์ตามข้อความหรือ aria-label */
export function button(root: MiniElement, name: string): MiniElement {
  const hit = root.querySelectorAll('button, a, [role="button"]').find((b) =>
    (b.getAttribute('aria-label') ?? b.textContent).replace(/\s+/g, ' ').trim().includes(name));
  if (!hit) throw new Error(`ไม่พบปุ่ม "${name}"`);
  return hit;
}

export const hasButton = (root: MiniElement, name: string) => {
  try { return !!button(root, name); } catch { return false; }
};

/** react-dom ครอบ value/checked ไว้ที่ตัว node เพื่อจำค่าที่มันตั้งเอง — คนพิมพ์ต้องไม่ผ่านตัวครอบนั้น */
function setByUser(el: MiniElement, property: 'value' | 'checked', value: unknown) {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), property)!.set!.call(el, value);
}

export async function type(el: MiniElement, value: string) {
  const { act } = await import('react');
  if (el.disabled) throw new Error('ช่องนี้ปิดอยู่ พิมพ์ไม่ได้');
  await act(async () => {
    el.focus();
    setByUser(el, 'value', value);
    el.dispatchEvent(new MiniEvent('input'));
  });
  await settle(1);
}

/** กดเหมือนเบราว์เซอร์: ปุ่มที่ปิดอยู่ไม่ทำอะไร · checkbox/radio สลับก่อนส่ง event · ปุ่ม submit ส่งฟอร์มต่อ */
export async function click(el: MiniElement) {
  const { act } = await import('react');
  if (el.disabled) return;
  await act(async () => {
    const box = el instanceof MiniInput && (el.type === 'checkbox' || el.type === 'radio') ? el : null;
    const before = box?.checked;
    if (box) setByUser(box, 'checked', box.type === 'radio' ? true : !box.checked);
    if (el.matches('button, input, a, select, textarea')) el.focus();
    const go = el.dispatchEvent(new MiniEvent('click'));
    if (!go && box) setByUser(box, 'checked', before);
    const named = el.getAttribute('form');   // ปุ่มนอกฟอร์ม เช่นปุ่มยืนยันที่ท้ายหน้าต่าง
    const form = named ? miniDocument.getElementById(named) : el.closest('form');
    if (go && form && el.tagName === 'BUTTON' && el.type === 'submit') form.dispatchEvent(new MiniEvent('submit'));
  });
  await settle();
}

export async function press(el: MiniElement | null, key: string, shiftKey = false) {
  const { act } = await import('react');
  const event = new MiniEvent('keydown', { key, shiftKey });
  await act(async () => { (el ?? miniDocument.body).dispatchEvent(event); });
  await settle(1);
  return event;
}

export const active = () => miniDocument.activeElement;
