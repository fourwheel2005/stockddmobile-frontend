import axios from 'axios';
import { correctionsApi, type Correction, type ShiftCorrections } from '@/api/corrections';
import { moneyControlApi } from '@/api/moneyControl';

/** รายการของกะที่จะแสดง — ที่ระบบสินเชื่อไม่ให้แก้ ไม่นับ เพราะยอดไม่ได้เปลี่ยน */
export function shiftEntries({ own, earlier }: ShiftCorrections) {
  const real = (list: Correction[]) => list.filter((c) => c.state !== 'REFUSED');
  const shown = { own: real(own), earlier: real(earlier) };
  return {
    ...shown,
    total: shown.own.length + shown.earlier.length,
    /** เอกสารของกะนี้ที่ยังรอคำตอบ — ยอดที่ควรมียังเปลี่ยนได้ */
    sending: shown.own.some((c) => c.state === 'SENDING'),
  };
}

/** null = ไม่พิมพ์หัวข้อนี้ (ใบสรุปเหมือนเดิม) · UNREADABLE = ควรมีแต่โหลดไม่ได้ ต้องพิมพ์บอก */
export type CorrectionsForPrint = ShiftCorrections | 'UNREADABLE' | null;

/** ถามใหม่ทุกครั้งที่พิมพ์ — ใบสรุปของกะที่ปิดไปแล้วต้องมีการแก้ล่าสุดด้วย */
export async function correctionsForPrint(sessionId: string): Promise<CorrectionsForPrint> {
  const [list, control] = await Promise.allSettled([correctionsApi.ofShift(sessionId), moneyControlApi.get()]);
  const known = control.status === 'fulfilled' ? control.value : null;
  const on = known ? known.billCorrection || known.otherCorrection : null;   // null = ไม่รู้ว่าเปิดไหม
  if (list.status === 'fulfilled') return on || shiftEntries(list.value).total > 0 ? list.value : null;
  const missing = axios.isAxiosError(list.reason) && list.reason.response?.status === 404;   // backend รุ่นก่อน FIX-251
  return on === false || missing ? null : 'UNREADABLE';
}
