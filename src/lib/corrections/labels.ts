import type { Correction, CorrectionWarning } from '@/api/corrections';
import { satangText, signedBahtText } from './money';
import { toSatang } from '@/lib/pos/tender';

export const DOC_LABEL: Record<Correction['docType'], string> = {
  BILL: 'บิล', DEPOSIT: 'ใบมัดจำ', REPAIR: 'งานซ่อม', MOVEMENT: 'รายการเก๊ะ',
};

/** กะที่ปิดแล้ว: ส่วนต่างเงินที่นับได้กับที่ควรมี */
export function varianceText(baht: number | null): string {
  const s = toSatang(baht ?? 0);
  return s === 0 ? 'ตรง' : `${s < 0 ? 'ขาด' : 'เกิน'} ${satangText(Math.abs(s))}`;
}

/** หมายเหตุไม่บังคับ — ไม่กรอกให้บอกตรงๆ (H3) */
export const noteText = (note: string | null) => note?.trim() || 'ไม่ได้ระบุ';

export const drawerText = (cashDelta: number) =>
  (toSatang(cashDelta) === 0 ? 'เงินสดในเก๊ะไม่เปลี่ยน' : `เงินสดในเก๊ะ ${signedBahtText(cashDelta)} บาท`);

/** สัญญาที่แก้ไปพร้อมกัน · null = ไม่มีสัญญา หรือเลือกไม่แก้ */
export function contractsText({ contractNumber, toContractNumber }: Pick<Correction, 'contractNumber' | 'toContractNumber'>): string | null {
  if (toContractNumber) return `ย้ายจากสัญญา ${contractNumber ?? '-'} ไปสัญญา ${toContractNumber}`;
  return contractNumber ? `สัญญา ${contractNumber}` : null;
}

const CONTRACT_STATUS: Record<string, string> = {
  active: 'กำลังผ่อน', closed: 'ปิดแล้ว',
};
export const contractStatusText = (status: string) => CONTRACT_STATUS[status] ?? status;

/** คำเตือนเดียวกันมาได้ทั้งจากบิลและจากสัญญา — แสดงครั้งเดียว */
export function mergeWarnings(...lists: (CorrectionWarning[] | null | undefined)[]): CorrectionWarning[] {
  const seen = new Map<string, CorrectionWarning>();
  for (const w of lists.flatMap((l) => l ?? [])) if (!seen.has(w.message)) seen.set(w.message, w);
  return [...seen.values()];
}
