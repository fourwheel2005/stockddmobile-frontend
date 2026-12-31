import type {
  PartItem, PartStatus, PartsHistory, PartsHistoryRequest, PhonePart, SerializedItemResponse,
} from '@/types/api';

/**
 * ประวัติอะไหล่และการซ่อมของ iPhone มือ 2 (FIX-248) — ดูในเครื่องที่ ตั้งค่า > ทั่วไป > เกี่ยวกับ
 * รุ่นไหนต้องตรวจชิ้นใด เซิร์ฟเวอร์เป็นคนบอก (supported) · หน้าเว็บไม่เดาเอง
 */

export const PART_LABEL: Record<PhonePart, string> = {
  BATTERY: 'แบตเตอรี่ (Battery)',
  DISPLAY: 'หน้าจอ (Display)',
  REAR_CAMERA: 'กล้องหลัง (Rear Camera)',
  FRONT_CAMERA: 'กล้อง TrueDepth / Face ID',
  LOGIC_BOARD: 'แผงวงจรหลัก (Logic Board)',
};

export type PartTone = 'ok' | 'info' | 'warn';

export const PART_STATUS: Record<PartStatus, { label: string; tone: PartTone }> = {
  USED: { label: 'ใช้แล้ว', tone: 'info' },
  GENUINE: { label: 'ของแท้', tone: 'info' },
  UNKNOWN: { label: 'ไม่ทราบประวัติชิ้นส่วน', tone: 'warn' },
  NO_RECORD: { label: 'ไม่มีประวัติซ่อม', tone: 'ok' },
  UNFINISHED: { label: 'ซ่อมยังไม่เสร็จ', tone: 'warn' },
  UNVERIFIED: { label: 'ยังไม่ยืนยัน', tone: 'warn' },
  CANNOT_CHECK: { label: 'ตรวจไม่ได้', tone: 'warn' },
};

/** คำจาก Stock รุ่นใหม่ยังต้องเห็นและตรวจซ้ำได้ */
export function partStatus(status: PartStatus): { label: string; tone: PartTone } {
  return Object.hasOwn(PART_STATUS, status) ? PART_STATUS[status] : { label: status, tone: 'warn' };
}

export function hasEveryPart(parts: PartsHistory): boolean {
  const names = new Set(parts.supported);
  return names.size > 0 && names.size === parts.supported.length && parts.items.length === names.size
    && parts.items.every((item) => names.delete(item.part) && !!item.status);
}

/** คำที่ร้านให้เลือก (FIX-250) */
const CHOICES: PartStatus[] = ['USED', 'GENUINE', 'UNKNOWN', 'NO_RECORD'];

/**
 * ตัวเลือกของชิ้นหนึ่ง · held = ค่าที่เครื่องนี้มีอยู่ (ที่บันทึกไว้ / ที่เลือกอยู่บนจอ)
 * ค่าเดิมที่เลิกให้เลือกแล้วยังต้องเห็นและเลือกกลับได้ ไม่งั้นเปิดแล้วบันทึกค่าจะหาย
 */
export function statusesFor(...held: (PartStatus | '' | undefined)[]): { value: PartStatus; label: string }[] {
  return [...new Set([...CHOICES, ...held.filter((s): s is PartStatus => !!s)])]
    .map((value) => ({ value, label: partStatus(value).label }));
}

export interface PartInput { status: PartStatus | ''; note: string }
/** ฟอร์ม: ชิ้นที่ไม่มีในนี้ = ยังไม่ได้เลือก ({} = ยังไม่ได้ตรวจ) */
export type PartsForm = Partial<Record<PhonePart, PartInput>>;

const touched = (i: PartInput | undefined) => !!i && (i.status !== '' || i.note.trim() !== '');
const names = (parts: PhonePart[]) => parts.map((p) => PART_LABEL[p]).join(', ');

export function partsFormFrom(saved: PartsHistory | null | undefined): PartsForm {
  return Object.fromEntries((saved?.items ?? []).map((i) => [i.part, { status: i.status, note: i.note ?? '' }]));
}

/** ปุ่ม "ไม่มีประวัติซ่อมทุกชิ้น" — เติมเฉพาะชิ้นที่ยังไม่ได้เลือก */
export function allNoRecord(supported: PhonePart[], form: PartsForm = {}): PartsForm {
  return Object.fromEntries(supported.map((p) => [p,
    form[p]?.status ? form[p] : { status: 'NO_RECORD', note: form[p]?.note ?? '' }]));
}

/** null = บันทึกได้ · กติกาเดียวกับเซิร์ฟเวอร์: ครบทุกชิ้น หรือไม่กรอกเลย (ถ้าร้านไม่บังคับ) */
export function partsProblem(form: PartsForm, supported: PhonePart[], required: boolean): string | null {
  if (!supported.some((p) => touched(form[p]))) {
    return required && supported.length > 0 ? `ยังไม่ได้ตรวจประวัติอะไหล่: ${names(supported)}` : null;
  }
  const missing = supported.filter((p) => !form[p]?.status);
  if (missing.length > 0) return `เลือกประวัติอะไหล่ให้ครบ ยังขาด: ${names(missing)}`;
  const noReason = supported.filter((p) => form[p]?.status === 'CANNOT_CHECK' && !form[p]?.note.trim());
  return noReason.length > 0 ? `บอกเหตุผลที่ตรวจไม่ได้: ${names(noReason)}` : null;
}

interface Rule { supported: PhonePart[]; required: boolean; loading: boolean; failed?: boolean }

/** ฟอร์มที่มีเครื่องเดียว (มือ 2) */
export function partsFormProblem(form: PartsForm | undefined, rule: Rule): string | null {
  if (rule.loading) return 'กำลังโหลดรายการอะไหล่ของรุ่นนี้ รอสักครู่แล้วบันทึกใหม่';
  // โหลดไม่ได้ = ไม่รู้ว่าต้องส่งชิ้นใด → ห้ามบันทึกโดยทิ้งค่าที่กรอกไว้เงียบ ๆ
  if (rule.failed && (rule.required || Object.values(form ?? {}).some(touched))) {
    return 'โหลดรายการอะไหล่ของรุ่นนี้ไม่ได้ กด "ลองใหม่" ก่อนบันทึก';
  }
  return partsProblem(form ?? {}, rule.supported, rule.required);
}

/** หลายเครื่องในฟอร์มเดียว: ชี้เครื่องแรกที่ยังไม่ครบ · no = ลำดับบนจอ · ส่งมาเฉพาะเครื่องมือ 2 */
export function partsRowsProblem(rows: { no: number; form: PartsForm | undefined }[], rule: Rule): string | null {
  for (const { no, form } of rows) {
    const problem = partsFormProblem(form, rule);
    if (problem) return `เครื่องที่ ${no}: ${problem}`;
  }
  return null;
}

/** ฟอร์ม → คำขอ · ไม่ได้กรอกเลย = undefined (ไม่ส่ง) */
export function partsRequest(form: PartsForm, supported: PhonePart[]): PartsHistoryRequest | undefined {
  if (!supported.some((p) => touched(form[p]))) return undefined;
  const items = supported.flatMap((part): PartItem[] => {
    const i = form[part];
    return i?.status ? [{ part, status: i.status, note: i.note.trim() || null }] : [];
  });
  return { items };
}

/**
 * กด "เข้าสต็อก" แล้วต้องเปิดฟอร์มอะไหล่ก่อนไหม · กลับจากซ่อม/จากลูกค้า = ตรวจใหม่เสมอ
 * เครื่องเทิร์นที่กรอกไว้ในหน้าแก้ไขแล้ว = เข้าได้เลย
 */
export function needsPartsAtIntake(item: SerializedItemResponse): boolean {
  if (!item.parts || item.parts.supported.length === 0) return false;
  return item.status !== 'PENDING_INTAKE' || !hasEveryPart(item.parts);
}

/** บรรทัดสรุปในรายการเครื่อง · null = เครื่องนี้ไม่ต้องตรวจ หรือเซิร์ฟเวอร์รุ่นเก่า */
export function partsSummary(parts: PartsHistory | null | undefined): { text: string; tone: PartTone } | null {
  if (!parts || parts.supported.length === 0) return null;
  if (!hasEveryPart(parts)) return { text: 'ยังไม่ได้ตรวจอะไหล่', tone: 'warn' };
  const changed = parts.items.filter((i) => i.status !== 'NO_RECORD');
  if (changed.length === 0) return { text: 'ไม่มีประวัติซ่อมทุกชิ้น', tone: 'ok' };
  return {
    text: changed.map((i) => `${PART_LABEL[i.part] ?? i.part}: ${partStatus(i.status).label}`).join(' · '),
    tone: changed.some((i) => partStatus(i.status).tone === 'warn') ? 'warn' : 'info',
  };
}
