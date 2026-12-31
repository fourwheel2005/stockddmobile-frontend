import type { QueryClient } from '@tanstack/react-query';

/** แก้ยอดแล้วกระทบทั้งตัวเอกสาร เก๊ะ และรายการบิลที่ถูกแก้ของกะ — โหลดใหม่ทุกหน้าที่เปิดค้างอยู่ */
const AFFECTED = [
  'sales-orders', 'order-detail', 'order-correction', 'order-corrections', 'transactions',
  'device-latest-order', 'device-installment-order', 'device-deposits', 'repair-tickets', 'repair-payments',
  'cash-session', 'cash-register-history', 'cash-register-summary', 'shift-corrections',
];

export function refreshAfterCorrection(qc: QueryClient): void {
  for (const key of AFFECTED) void qc.invalidateQueries({ queryKey: [key] });
}
