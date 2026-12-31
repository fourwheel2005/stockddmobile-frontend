import { posApi } from '@/api/pos';
import type { SalesOrderResponse } from '@/types/api';

/**
 * บิลที่หน้าจอถืออยู่อาจถูก ADMIN แก้ยอดไปแล้วจากเครื่องอื่น (FIX-251)
 * จำนวนครั้งที่แก้ไม่ตรงกับเซิร์ฟเวอร์ = โหลดใหม่ก่อนพิมพ์ ไม่งั้นใบเสร็จเป็นยอดเก่า
 */
export async function currentBill(order: SalesOrderResponse, correctionCount: number): Promise<SalesOrderResponse> {
  return (order.correctionCount ?? 0) === correctionCount ? order : posApi.getOrder(order.id);
}
