import axios from 'axios';
import { extractErrorMessage } from '@/api/client';
import { newRequestId } from '@/lib/requestId';

/** รหัสคำสั่งแก้ ผูกกับเนื้อหาที่ยืนยัน (ตัวเลขใหม่ + ผลที่เห็น + หมายเหตุ) */
export interface CommandKey { key: string; body: string }

/**
 * เนื้อหาเดิม = รหัสเดิม → เน็ตหลุดแล้วกดยืนยันซ้ำ ระบบแก้ครั้งเดียว (S1)
 * ตัวเลขเปลี่ยน = คำสั่งใหม่ · ถูกปฏิเสธแล้ว caller ต้องทิ้งรหัสเดิมเอง เพราะคำตอบของรหัสนั้นคงเดิมตลอด
 */
export function commandKey(prev: CommandKey | null, body: unknown, make: () => string = newRequestId): CommandKey {
  const text = JSON.stringify(body);
  return prev?.body === text ? prev : { key: make(), body: text };
}

/**
 * UNKNOWN = ไม่รู้ว่าแก้ไปหรือยัง · CODE = รหัสร้านไม่ผ่าน (ยังไม่ได้แก้อะไร ใส่ใหม่ได้) · REFUSED = ระบบไม่ให้แก้
 */
export type ConfirmFailure = 'UNKNOWN' | 'CODE' | 'REFUSED';

export function confirmFailure(err: unknown): ConfirmFailure {
  if (!axios.isAxiosError(err) || !err.response) return 'UNKNOWN';
  const { status } = err.response;
  if (status >= 500 || status === 408) return 'UNKNOWN';
  if (status === 401 || status === 403 || status === 423 || /รหัส(ร้าน|ความปลอดภัย|ผิด|ไม่ถูก)/.test(extractErrorMessage(err))) {
    return 'CODE';
  }
  return status === 429 ? 'UNKNOWN' : 'REFUSED';
}
