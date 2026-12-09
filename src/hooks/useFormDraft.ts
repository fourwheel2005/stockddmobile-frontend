import { useCallback, useEffect, useRef } from 'react';
import type { FieldValues, UseFormReturn } from 'react-hook-form';
import { useAuthStore } from '@/stores/authStore';
import { draftKey, readDraft, removeDraft, reviveDraft, sameJson, writeDraft } from '@/lib/draft/draftStorage';

/**
 * ร่างอัตโนมัติสำหรับฟอร์ม react-hook-form (FIX-242) — ค่าในฟอร์มรอด Refresh
 *
 * - เปิดฟอร์ม: มีร่าง → เติมกลับเข้าฟอร์ม (ค่าเริ่มต้นเดิมยังเป็น default → isDirty ใช้ได้ตามเดิม)
 * - พิมพ์: เก็บร่างทุกครั้งที่ค่าเปลี่ยน · ค่ากลับเท่าค่าเริ่มต้น = ลบร่าง
 * - คืน `clear()` ไว้เรียกหลังบันทึกสำเร็จ/กดยกเลิก
 * - `key` = null → ไม่เก็บ (เช่น ฟอร์มยังรอข้อมูลจาก server)
 */
export function useFormDraft<T extends FieldValues>(form: UseFormReturn<T>, key: string | null): () => void {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const fullKey = key ? draftKey(userId, key) : null;
  const restoredFor = useRef<string | null>(null);
  const skipWrite = useRef(false);

  useEffect(() => {
    if (!fullKey || restoredFor.current === fullKey) return;
    restoredFor.current = fullKey;
    const defaults = form.formState.defaultValues as T | undefined;
    const revived = reviveDraft<T>(readDraft(fullKey), (defaults ?? {}) as T);
    if (revived && !sameJson(revived, defaults)) {
      skipWrite.current = true;
      form.reset(revived, { keepDefaultValues: true });
      skipWrite.current = false;
    }
  }, [fullKey, form]);

  useEffect(() => {
    if (!fullKey) return;
    const sub = form.watch((values) => {
      if (skipWrite.current) return;
      if (sameJson(values, form.formState.defaultValues)) removeDraft(fullKey);
      else writeDraft(fullKey, values);
    });
    return () => sub.unsubscribe();
  }, [fullKey, form]);

  return useCallback(() => removeDraft(fullKey), [fullKey]);
}
