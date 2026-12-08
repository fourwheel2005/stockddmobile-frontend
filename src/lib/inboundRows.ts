/**
 * กติกากลางของ "แถวเครื่อง" ในฟอร์มรับเข้า (FIX-238) — ใช้ร่วมกันทุกฟอร์มที่รับเครื่องรายตัว
 * หลักการ: แถวที่ไม่มี IMEI/Serial ห้ามถูกทิ้งเงียบๆ ตอนบันทึก และรหัสที่ยิงมาต้องได้แถวเสมอ
 */

export interface IdentityRow {
  imei?: string | null;
  serialNumber?: string | null;
}

/** แถวนี้เป็น "เครื่อง 1 เครื่อง" แล้วหรือยัง — มี IMEI หรือ Serial อย่างใดอย่างหนึ่ง */
export function hasIdentity(row: IdentityRow): boolean {
  return Boolean((row.imei ?? '').trim() || (row.serialNumber ?? '').trim());
}

/**
 * เลขแถว (เริ่ม 1 ตามที่เห็นบนจอ) ที่ยังไม่มี IMEI/Serial ทั้งที่ฟอร์มมีเครื่องอื่นกรอกแล้ว
 * ฟอร์มว่างทั้งหมดคืน [] — กรณีนั้นแจ้ง "ใส่อย่างน้อย 1 เครื่อง" ตามเดิม
 */
export function blankRowNumbers(rows: IdentityRow[]): number[] {
  if (!rows.some(hasIdentity)) return [];
  return rows.flatMap((row, index) => (hasIdentity(row) ? [] : [index + 1]));
}

/** ข้อความถามยืนยันก่อนบันทึกเมื่อมีแถวว่าง — บอกเลขแถวและจำนวนเครื่องที่จะได้จริง */
export function confirmBlankRowsMessage(blankRows: number[], deviceCount: number, unit = 'เครื่อง'): string {
  return `แถวที่ ${blankRows.join(', ')} ยังไม่มี IMEI/Serial — แถวนี้จะไม่ถูกรับเข้า\n\n`
    + `OK = บันทึกเฉพาะ ${deviceCount} ${unit}ที่กรอกแล้ว\n`
    + `Cancel = กลับไปใส่ IMEI/Serial ให้ครบ (ถ้ายิงแล้วเลขไม่ขึ้น ให้ยิงใหม่)`;
}

/**
 * วางรหัสที่ยิง/วางมา ลงแถว: เติมแถวว่างแถวแรกก่อน ที่เหลือเพิ่มแถวใหม่ (ลอกค่าจากแถวล่าสุด)
 * ไม่แก้ array เดิม
 */
export function placeScannedCodes<Row extends IdentityRow>(
  rows: Row[],
  codes: string[],
  field: 'imei' | 'serialNumber',
  cloneRow: (last: Row | undefined) => Row,
): Row[] {
  const next = [...rows];
  for (const code of codes) {
    const blank = next.findIndex((row) => !hasIdentity(row));
    if (blank >= 0) next[blank] = { ...next[blank], [field]: code };
    else next.push({ ...cloneRow(next[next.length - 1]), [field]: code });
  }
  return next;
}
