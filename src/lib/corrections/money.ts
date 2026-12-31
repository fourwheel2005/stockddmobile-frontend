import { toSatang } from '@/lib/pos/tender';

/** ข้อความผิดรูปในช่องเงิน */
export const MONEY_FORMAT_ERROR = 'ใส่ตัวเลข 0 ขึ้นไป ทศนิยมไม่เกิน 2 ตำแหน่ง';

/**
 * ข้อความในช่องเงิน → สตางค์จำนวนเต็ม · ว่าง = null · ผิดรูป (ติดลบ ตัวอักษร ทศนิยมเกิน 2) = NaN
 * ไม่ปัดเศษให้ — ยอดที่แก้ต้องตรงทุกสตางค์ (M1)
 */
export function parseMoney(text: string): number | null {
  const t = text.replace(/,/g, '').trim();
  if (t === '') return null;
  // "12." = กำลังพิมพ์ทศนิยมอยู่ ยังไม่ใช่ข้อผิดพลาด
  return /^\d{1,9}(\.\d{0,2})?$/.test(t) ? toSatang(Number(t)) : Number.NaN;
}

/** บาทจาก API → ข้อความในช่อง · 0/ไม่มี = ว่าง (ช่องมี placeholder 0) */
export function moneyText(baht: number | null | undefined): string {
  return baht ? String(toSatang(baht) / 100) : '';
}

/** สตางค์ → "2,690.00" */
export function satangText(satang: number): string {
  return (satang / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** สตางค์พร้อมเครื่องหมาย เช่น "+300.00" / "−2,000.00" / "0.00" */
export function signedText(satang: number): string {
  if (satang === 0) return '0.00';
  return `${satang > 0 ? '+' : '−'}${satangText(Math.abs(satang))}`;
}

export const bahtText = (baht: number | null | undefined) => (baht == null ? '-' : satangText(toSatang(baht)));
export const signedBahtText = (baht: number) => signedText(toSatang(baht));
