/**
 * ร่างอัตโนมัติ (FIX-242) — เก็บข้อมูลที่พนักงานพิมพ์ค้างไว้บนหน้าจอ ให้ Refresh / โหลดหน้าใหม่แล้วไม่หาย
 *
 * - เก็บใน sessionStorage ของแท็บนั้น: รอด Refresh, โหลดเวอร์ชันใหม่, เด้งไป login แล้วกลับมา
 *   แต่ไม่ข้ามแท็บ (เปิด POS 2 แท็บ ตะกร้าไม่ปนกัน) และหายเมื่อปิดแท็บ (เครื่องร้านใช้ร่วมกัน)
 * - ผูกกับผู้ใช้ที่ login อยู่: คนละคนไม่เห็นร่างของกัน · กดออกจากระบบ = ล้างร่างของแท็บนั้นทิ้ง
 * - ร่างเก่าเกิน DRAFT_TTL_MS ไม่กู้คืน (กันข้อมูลค้างข้ามวัน)
 * - เก็บได้เฉพาะข้อมูลที่แปลงเป็น JSON ได้ (ไฟล์/รูปที่แนบ เก็บไม่ได้ → ต้องแนบใหม่)
 */

export const DRAFT_PREFIX = 'stockdd.draft.v1:';
export const DRAFT_TTL_MS = 18 * 60 * 60 * 1000;

interface Envelope { v: unknown; t: number }

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.sessionStorage ? window.sessionStorage : null;
  } catch {
    return null;   // บางเบราว์เซอร์ (โหมดส่วนตัว/ปิด storage) โยน error ตอนแตะ sessionStorage
  }
}

/** key เต็มของร่าง — `null` = ยังไม่รู้ผู้ใช้ → ไม่เก็บ */
export function draftKey(userId: string | null | undefined, key: string): string | null {
  if (!userId || !key) return null;
  return `${DRAFT_PREFIX}${userId}:${key}`;
}

/** อ่านร่าง · ไม่มี/เสีย/หมดอายุ → undefined (และลบทิ้ง) */
export function readDraft(fullKey: string | null, now: number = Date.now()): unknown {
  const s = storage();
  if (!s || !fullKey) return undefined;
  try {
    const raw = s.getItem(fullKey);
    if (raw == null) return undefined;
    const env = JSON.parse(raw) as Envelope;
    if (!env || typeof env !== 'object' || !('v' in env) || typeof env.t !== 'number' || now - env.t > DRAFT_TTL_MS) {
      s.removeItem(fullKey);
      return undefined;
    }
    return env.v;
  } catch {
    try { s.removeItem(fullKey); } catch { /* noop */ }
    return undefined;
  }
}

export function writeDraft(fullKey: string | null, value: unknown, now: number = Date.now()): void {
  const s = storage();
  if (!s || !fullKey) return;
  try {
    s.setItem(fullKey, JSON.stringify({ v: value, t: now } satisfies Envelope));
  } catch {
    /* storage เต็ม/ปิด — ข้ามเงียบๆ หน้าจอยังทำงานตามปกติ */
  }
}

export function removeDraft(fullKey: string | null): void {
  const s = storage();
  if (!s || !fullKey) return;
  try { s.removeItem(fullKey); } catch { /* noop */ }
}

/** ล้างร่างทั้งหมดในแท็บนี้ (หรือเฉพาะ key ที่ขึ้นต้นด้วย scope ของผู้ใช้/หน้าจอ) */
export function clearDrafts(userId?: string | null, scope?: string): void {
  const s = storage();
  if (!s) return;
  const prefix = `${DRAFT_PREFIX}${userId ? `${userId}:${scope ?? ''}` : ''}`;
  try {
    const keys: string[] = [];
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k && k.startsWith(prefix)) keys.push(k);
    }
    keys.forEach((k) => s.removeItem(k));
  } catch { /* noop */ }
}

/** เทียบค่าแบบ JSON — ใช้ตัดสินว่าฟอร์มกลับเป็นค่าเริ่มต้นแล้ว (= ไม่มีร่าง) */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  try { return JSON.stringify(a) === JSON.stringify(b); } catch { return false; }
}

const isPlainObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

/**
 * ตัดสินว่าค่าที่กู้มาใช้แทนค่าเริ่มต้นได้ไหม (กันร่างจากโค้ดเวอร์ชันเก่าที่รูปร่างต่างกันทำหน้าพัง)
 * - ค่าเริ่มต้น null/undefined → รับได้ทุกอย่างที่ไม่ใช่ undefined
 * - ชนิดต้องตรงกัน (string/number/boolean/array/object)
 * - object → เติม field ที่ร่างเก่าไม่มีจากค่าเริ่มต้น
 */
export function reviveDraft<T>(stored: unknown, initial: T): T | undefined {
  if (stored === undefined) return undefined;
  if (initial === null || initial === undefined) return stored as T;
  if (stored === null) return undefined;
  if (Array.isArray(initial)) return Array.isArray(stored) ? (stored as T) : undefined;
  if (isPlainObject(initial)) {
    return isPlainObject(stored) ? ({ ...initial, ...stored } as T) : undefined;
  }
  if (typeof stored !== typeof initial) return undefined;
  if (typeof stored === 'number' && !Number.isFinite(stored)) return undefined;
  return stored as T;
}
