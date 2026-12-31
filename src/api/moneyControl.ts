import { api } from './client';

/** สวิตช์แก้ยอดเงินของร้าน (FIX-251) — ทุกตัวเริ่มที่ปิด = ทำงานเหมือนเดิมทุกจุด */
export interface MoneyControl {
  /** ADMIN แก้ยอดเงินในบิลได้ */
  billCorrection: boolean;
  /** ADMIN แก้เงินมัดจำ งานซ่อม และรายการเก๊ะที่พิมพ์เองได้ */
  otherCorrection: boolean;
  /** บิลผ่อนที่ POS: พนักงานเลือกได้เฉพาะแผนที่ร้านตั้งไว้ */
  planLock: boolean;
  /** บัญชีที่ระบบสินเชื่อใช้ออกบิล — ระบบสินเชื่อตรวจแผนมาแล้ว จึงไม่ถูกล็อกซ้ำ */
  planLockExempt: string | null;
  /** ล็อกมีผลกับผู้ใช้คนนี้ไหม (backend ตัดสิน: เปิดสวิตช์ + ไม่ใช่ ADMIN + ไม่ใช่บัญชีข้างบน) */
  planLockedForMe: boolean;
  version: number;
}

export type MoneyControlUpdate = Omit<MoneyControl, 'planLockedForMe'>;

export const moneyControlApi = {
  get: () => api.get<MoneyControl>('/money-control').then((r) => r.data),
  update: (body: MoneyControlUpdate) => api.put<MoneyControl>('/money-control', body).then((r) => r.data),
};
