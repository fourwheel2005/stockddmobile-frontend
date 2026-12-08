import { useEffect, useRef } from 'react';
import { ScanBurstDetector, classifyScanTarget, isMisdirectedScan } from '@/lib/scanCapture';

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const isField = (target: EventTarget | null): target is Field =>
  target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;

/** คืนค่าช่องกลับเป็นก่อนถูกยิงทับ — ใช้ setter ของ prototype เพื่อให้ React (controlled input) เห็นการเปลี่ยน */
function restoreField(field: Field, value: string): void {
  if (field.value === value) return;
  const proto = field instanceof HTMLInputElement ? HTMLInputElement.prototype
    : field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype
    : HTMLSelectElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(field, value);
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.dispatchEvent(new Event('change', { bubbles: true }));
}

/**
 * ฟอร์มรับเข้า: ดักการยิงสแกนที่ลงผิดที่ แล้วส่งรหัสให้ฟอร์มเพิ่มเป็นเครื่องแถวใหม่ (FIX-238)
 *
 * เดิมเครื่องยิงพิมพ์ลงช่องที่ focus อยู่ — ถ้า focus ค้างที่ช่อง IMEI ที่มีเลขแล้ว / ปุ่ม / ช่องสี-ราคา-มือ
 * เลขที่ยิงหายเงียบ (ไม่มีข้อความเตือน) → รับเข้าเป็นชุดแล้วเครื่องหาย 1
 * กติกาว่าจุดไหนนับเป็น "ผิดที่" อยู่ใน lib/scanCapture (มี test) · ช่องที่ทำเครื่องหมายด้วย data-scan:
 *   accept = ช่องยิงสแกน · identity = IMEI/Serial ของแถว · row = กล่องแถวเครื่อง
 *
 * ผูกที่ document (capture) จึงมาก่อน handler ของ React: หยุด Enter ไม่ให้ไปกดปุ่มที่ focus อยู่ได้
 */
export function useScanCatcher(onScan: (code: string) => void, enabled = true): void {
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled) return undefined;
    const detector = new ScanBurstDetector();
    let origin: EventTarget | null = null;
    let valueAtStart = '';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) {
        detector.reset();
        return;
      }
      if (event.key === 'Enter') {
        const code = detector.finish(event.timeStamp);
        if (!code || event.target !== origin) return;
        const target = event.target instanceof Element ? event.target : null;
        if (!isMisdirectedScan({ kind: classifyScanTarget(target), valueAtStart })) return;
        event.preventDefault();
        event.stopPropagation();
        if (isField(target)) restoreField(target, valueAtStart);
        // เรียกหลัง React วาดผลของการคืนค่าช่องเสร็จ — ฟอร์มที่คำนวณจาก state ล่าสุด (ไม่ใช่ functional update)
        // จะได้ไม่เขียนทับค่าที่เพิ่งคืนด้วยค่าที่ถูกยิงทับ
        window.setTimeout(() => onScanRef.current(code), 0);
        return;
      }
      if (event.key.length !== 1) return;   // Shift / ลูกศร ฯลฯ ไม่ใช่ตัวอักษร
      if (event.target !== origin) detector.reset();   // ย้ายช่องกลางคัน = ไม่ใช่ชุดเดียวกัน
      if (detector.push(event.key, event.timeStamp)) {
        origin = event.target;
        valueAtStart = isField(event.target) ? event.target.value : '';
      }
    };

    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [enabled]);
}
