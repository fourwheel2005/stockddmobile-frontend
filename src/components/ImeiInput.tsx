import type { InputHTMLAttributes, KeyboardEvent } from 'react';
import toast from 'react-hot-toast';
import { IMEI_LENGTH, cleanImei, imeiDigits } from '@/lib/imei';

/** id ของข้อความ "ช่องเต็มแล้ว" — ฟอร์มใช้ปิดข้อความนี้เมื่อดึงเลขที่ยิงไปเป็นแถวใหม่ให้แล้ว */
export const IMEI_FULL_TOAST_ID = 'imei-full';

/**
 * พิมพ์/ยิงตัวเลขลงช่อง IMEI ที่ครบ 15 หลักแล้ว → ช่องไม่รับเพิ่ม (maxLength) ซึ่งเดิมเงียบสนิท
 * เครื่องถัดไปที่ยิงทับช่องเดิมจึงหายโดยไม่มีใครรู้ (FIX-238) — แจ้งให้เห็นทุกครั้ง
 */
export function warnIfImeiFull(event: KeyboardEvent<HTMLInputElement>): void {
  if (!/^\d$/.test(event.key) || event.ctrlKey || event.metaKey || event.altKey) return;
  const input = event.currentTarget;
  if (input.value.length < IMEI_LENGTH || input.selectionStart !== input.selectionEnd) return;
  toast.error('ช่อง IMEI นี้ครบ 15 หลักแล้ว — เลขที่พิมพ์/ยิงเพิ่มไม่ถูกบันทึก · เครื่องถัดไปใส่ในแถวใหม่',
    { id: IMEI_FULL_TOAST_ID, duration: 5000 });
}

/** ป้ายนับหลักท้ายช่อง IMEI เช่น 14/15 — เทา = ยังว่าง · แดง = ยังไม่ครบ · เขียว = ครบ 15 (FIX-211) */
export function ImeiCount({ value, className = '' }: { value: string | null | undefined; className?: string }) {
  const n = imeiDigits(value);
  const tone = n === 0 ? 'text-slate-400' : n === IMEI_LENGTH ? 'text-emerald-600' : 'text-rose-600';
  return (
    <span aria-label={`IMEI ${n} จาก ${IMEI_LENGTH} หลัก`}
          className={`pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 font-mono text-[11px] font-semibold tabular-nums ${tone} ${className}`}>
      {n}/{IMEI_LENGTH}
    </span>
  );
}

/** ขอบแดงเมื่อกรอกแล้วแต่ยังไม่ครบ 15 หลัก */
export const imeiBorder = (value: string | null | undefined): string => {
  const n = imeiDigits(value);
  return n > 0 && n !== IMEI_LENGTH ? 'border-rose-400 focus:border-rose-500' : '';
};

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string;
  /** ได้ค่าที่ล้างแล้ว (เลขล้วน ≤ 15 หลัก) */
  onChange: (digits: string) => void;
};

/** ช่อง IMEI แบบ controlled — รับเฉพาะตัวเลข 15 หลัก + ตัวนับท้ายช่อง */
export function ImeiInput({ value, onChange, className = 'input', disabled, onKeyDown, ...rest }: Props) {
  return (
    <div className="relative">
      <input {...rest} disabled={disabled} inputMode="numeric" maxLength={IMEI_LENGTH}
             className={`${className} pr-12 font-mono ${imeiBorder(value)}`}
             value={value} onChange={(e) => onChange(cleanImei(e.target.value))}
             onKeyDown={(e) => { warnIfImeiFull(e); onKeyDown?.(e); }} />
      {!disabled && <ImeiCount value={value} />}
    </div>
  );
}
