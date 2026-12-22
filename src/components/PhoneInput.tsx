/**
 * ช่องเบอร์โทร (FIX-245) — ใช้ทุกที่ในระบบ: พิมพ์/วางได้เฉพาะตัวเลข สูงสุด 10 หลัก
 * และขึ้นข้อความแดงใต้ช่องเมื่อยังไม่ครบ 10 หลัก / ไม่ขึ้นต้น 0 (backend ตรวจซ้ำเสมอ)
 */
import type { InputHTMLAttributes } from 'react';
import { cleanPhoneInput, phoneProblem } from '@/lib/phone';

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: string | null | undefined;
  onChange: (value: string) => void;
  /** ช่องบังคับ — ว่างก็ขึ้นข้อความ */
  required?: boolean;
  /** เบอร์ร้าน/สาขา: เก็บขีด/เว้นวรรคตามที่พิมพ์ (โชว์บนใบเสร็จ) */
  keepFormat?: boolean;
  /** ซ่อนข้อความแดง (ผู้เรียกแสดงเอง) */
  hideHint?: boolean;
}

export function PhoneInput({
  value, onChange, required = false, keepFormat = false, hideHint = false,
  className = 'input', placeholder = '0812345678', ...rest
}: Props) {
  const v = value ?? '';
  const problem = v === '' ? null : phoneProblem(v, required);
  return (
    <>
      <input
        {...rest}
        type="tel"
        inputMode="numeric"
        autoComplete="tel"
        className={`${className}${problem ? ' border-red-400 focus:border-red-500' : ''}`}
        placeholder={placeholder}
        value={v}
        aria-invalid={problem ? true : undefined}
        onChange={(e) => onChange(cleanPhoneInput(e.target.value, keepFormat))}
      />
      {!hideHint && problem && <p className="mt-1 text-xs text-red-600">{problem}</p>}
    </>
  );
}
