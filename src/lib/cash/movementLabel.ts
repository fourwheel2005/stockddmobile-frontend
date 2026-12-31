import type { CashMovementType } from '@/types/api';

const TYPE_TH: Record<CashMovementType, string> = {
  OPENING_FLOAT:           'เปิดเก๊ะ',
  SALE_CASH:               'ขายเงินสด',
  SALE_TRANSFER:           'ขายโดยรับโอน',
  SALE_CARD:               'รูดบัตร',
  SALE_QR:                 'รับ QR',
  FINANCE_PAYOUT_RECEIVED: 'ไฟแนนซ์โอนคืน',
  REFUND_CASH:             'คืนเงินสด',
  REFUND_TRANSFER:         'คืนผ่านโอน',
  PAYOUT_SHIPPING:         'ค่าจัดส่ง',
  PAYOUT_EXPENSE:          'จ่ายค่าใช้จ่าย',
  TRADEIN_PAYOUT:          'จ่ายส่วนต่างเทิร์น',
  CASH_IN:                 'เติมเงินสด',
  SAFE_DROP:               'เก็บเข้าตู้นิรภัย',
  PETTY_CASH_FROM_OWNER:   'ตา/ยายใส่เงิน',
  ADJUSTMENT:              'ปรับปรุง',
};

/** เงินมัดจำ/จองเครื่องใช้ประเภทเดียวกับการขาย (เข้า/ออกเก๊ะเหมือนกัน) — ป้ายต้องบอกว่าเป็นมัดจำ ไม่ใช่ "ขาย" (FIX-223) */
const DEPOSIT_TYPE_TH: Partial<Record<CashMovementType, string>> = {
  SALE_CASH:       'รับมัดจำ (เงินสด)',
  SALE_TRANSFER:   'รับมัดจำ (โอน)',
  SALE_CARD:       'รับมัดจำ (บัตร)',
  SALE_QR:         'รับมัดจำ (QR)',
  REFUND_CASH:     'คืนมัดจำ (เงินสด)',
  REFUND_TRANSFER: 'คืนมัดจำ (โอน)',
};

export function movementLabel(type: CashMovementType, referenceType?: string | null): string {
  if (type === 'ADJUSTMENT' && referenceType === 'CORRECTION') return 'แก้บิล / แก้ยอดเงิน';   // FIX-251
  return (referenceType === 'DEVICE_DEPOSIT' ? DEPOSIT_TYPE_TH[type] : undefined) ?? TYPE_TH[type];
}
