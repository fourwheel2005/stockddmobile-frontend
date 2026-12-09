import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { useAuthStore } from '@/stores/authStore';
import { clearDrafts, draftKey, readDraft, removeDraft, reviveDraft, sameJson, writeDraft } from '@/lib/draft/draftStorage';

export interface DraftOptions<T> {
  /** ตรวจ/แปลงค่าที่กู้มาเพิ่มเติม (เช่น enum ที่อาจเลิกใช้) · คืน undefined = ไม่กู้ */
  revive?: (stored: T) => T | undefined;
  /** ตัดสิ่งที่ห้ามเก็บก่อนบันทึกร่าง (เช่น รหัสผ่าน) — ค่าบนหน้าจอไม่เปลี่ยน */
  persist?: (value: T) => T;
}

/**
 * useState ที่ค่ารอด Refresh (FIX-242) — ใช้แทน useState ของช่องที่พนักงานพิมพ์ได้ทันที
 *
 * - `key` = ชื่อร่าง เช่น `pos.cart` · ต่อ entity ให้ใส่ id ด้วย เช่น `deposit.edit.<id>` · `null` = ไม่เก็บ
 * - ค่ากลับเป็นค่าเริ่มต้น (เช่นโค้ด reset หลังบันทึกสำเร็จ) → ลบร่างให้อัตโนมัติ
 * - ตัวที่ 3 ที่คืนมา = ล้างร่าง + กลับค่าเริ่มต้น (ใช้ตอนกดยกเลิก/บันทึกสำเร็จ ถ้าโค้ดไม่ได้ reset เอง)
 */
export function useDraftState<T>(
  key: string | null,
  initial: T | (() => T),
  options?: DraftOptions<T>,
): [T, Dispatch<SetStateAction<T>>, () => void] {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const fullKey = key ? draftKey(userId, key) : null;

  const initialRef = useRef<{ value: T } | null>(null);
  if (initialRef.current === null) {
    initialRef.current = { value: typeof initial === 'function' ? (initial as () => T)() : initial };
  }
  const reviveRef = useRef(options?.revive);
  reviveRef.current = options?.revive;
  const persistRef = useRef(options?.persist);
  persistRef.current = options?.persist;

  const load = (k: string | null): T => {
    const base = initialRef.current!.value;
    const revived = reviveDraft<T>(readDraft(k), base);
    if (revived === undefined) return base;
    const checked = reviveRef.current ? reviveRef.current(revived) : revived;
    return checked === undefined ? base : checked;
  };

  const [state, setState] = useState<{ k: string | null; v: T }>(() => ({ k: fullKey, v: load(fullKey) }));

  // key เปลี่ยน (เช่น ผู้ใช้เพิ่ง login เสร็จ / เปิดฟอร์มของอีกรายการ) → โหลดร่างของ key ใหม่
  let current = state;
  if (state.k !== fullKey) {
    current = { k: fullKey, v: load(fullKey) };
    setState(current);
  }

  useEffect(() => {
    if (!current.k) return;
    const toStore = persistRef.current ? persistRef.current(current.v) : current.v;
    const base = persistRef.current ? persistRef.current(initialRef.current!.value) : initialRef.current!.value;
    if (sameJson(toStore, base)) removeDraft(current.k);
    else writeDraft(current.k, toStore);
  }, [current.k, current.v]);

  const set: Dispatch<SetStateAction<T>> = useCallback((next) => {
    setState((prev) => ({
      k: prev.k,
      v: typeof next === 'function' ? (next as (p: T) => T)(prev.v) : next,
    }));
  }, []);

  const clear = useCallback(() => {
    setState((prev) => {
      removeDraft(prev.k);
      return { k: prev.k, v: initialRef.current!.value };
    });
  }, []);

  return [current.v, set, clear];
}

/**
 * ทิ้งร่างทั้งชุดของฟอร์ม/หน้าต่างหนึ่ง (key ที่ขึ้นต้นด้วย `scope` เช่น `deposit.reserve:`)
 * ใช้ตอนพนักงานกดปิด/ยกเลิกเอง หรือบันทึกสำเร็จ — Refresh ไม่ผ่านตรงนี้ ร่างจึงยังอยู่
 */
export function useDraftDiscard(scope: string): () => void {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  return useCallback(() => { if (userId) clearDrafts(userId, scope); }, [userId, scope]);
}

/**
 * ร่างของหน้าต่าง/ฟอร์มย่อย อยู่เท่าที่หน้าต่างยังเปิด — ปิด (ยกเลิก/บันทึกสำเร็จ/ออกจากหน้า) = ทิ้งร่าง
 * ส่วน Refresh/โหลดหน้าใหม่ React ไม่ได้ปิดหน้าต่างตามปกติ (ไม่ผ่าน cleanup) ร่างจึงยังอยู่ให้กู้
 */
export function useDraftLifetime(scope: string): void {
  const discard = useDraftDiscard(scope);
  const ref = useRef(discard);
  ref.current = discard;
  useEffect(() => () => ref.current(), []);
}
