/**
 * กติกาเบอร์โทรเดียวทั้งระบบ (FIX-245) — ตรงกับ backend `PhoneNumbers`:
 * ตัวเลข 10 หลัก ขึ้นต้นด้วย 0 · พิมพ์ขีด/เว้นวรรคได้ (นับเฉพาะตัวเลข)
 */

export const PHONE_RULE = 'เบอร์โทรต้องเป็นตัวเลข 10 หลัก ขึ้นต้นด้วย 0 (เช่น 0812345678)';

/** ตัดขีด/เว้นวรรค */
export function phoneDigits(raw: string | null | undefined): string {
  return (raw ?? '').replace(/[\s-]/g, '');
}

/** เหตุที่เบอร์ยังใช้ไม่ได้ · null = ใช้ได้ (หรือว่างในช่องไม่บังคับ) */
export function phoneProblem(raw: string | null | undefined, required = false): string | null {
  const d = phoneDigits(raw);
  if (d === '') return required ? 'กรอกเบอร์โทร (10 หลัก)' : null;
  if (!/^\d+$/.test(d)) return 'เบอร์โทรใส่ได้เฉพาะตัวเลข';
  if (!d.startsWith('0')) return 'เบอร์โทรต้องขึ้นต้นด้วย 0';
  if (d.length !== 10) return `เบอร์โทรต้องมี 10 หลัก (ตอนนี้ ${d.length} หลัก)`;
  return null;
}

/**
 * กรองสิ่งที่พิมพ์/วาง: เก็บเฉพาะตัวเลข สูงสุด 10 หลัก
 * `keepFormat` (เบอร์ร้าน/สาขา) = เก็บขีด/เว้นวรรคไว้ด้วย แต่ตัวเลขยังไม่เกิน 10
 */
export function cleanPhoneInput(raw: string, keepFormat = false): string {
  let digits = 0;
  let out = '';
  for (const ch of raw) {
    if (ch >= '0' && ch <= '9') {
      if (digits === 10) continue;
      digits += 1;
      out += ch;
    } else if (keepFormat && (ch === '-' || ch === ' ')) {
      out += ch;
    }
  }
  return keepFormat ? out.replace(/^[\s-]+/, '') : out;
}
