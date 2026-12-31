import { CheckCheck, Wrench } from 'lucide-react';
import {
  PART_LABEL, partStatus, allNoRecord, statusesFor, type PartInput, type PartTone, type PartsForm,
} from '@/lib/partsHistory';
import type { PartsRule } from '@/hooks/usePartsRule';
import type { PartStatus, PartsHistory, PhonePart } from '@/types/api';

const TONE: Record<PartTone, string> = {
  ok: 'border-emerald-500 bg-emerald-50 text-emerald-800',
  info: 'border-sky-500 bg-sky-50 text-sky-800',
  warn: 'border-amber-500 bg-amber-50 text-amber-900',
};
const EMPTY: PartInput = { status: '', note: '' };

/**
 * ช่องกรอกประวัติอะไหล่ iPhone มือ 2 (FIX-248) — ใช้ทุกทางที่เครื่องเข้าสต็อก และตอนแก้ไขเครื่อง
 * แสดงเฉพาะชิ้นที่รุ่นนั้นมีในหน้า "เกี่ยวกับ" ของเครื่อง · รุ่นที่ไม่มี = ไม่แสดงอะไรเลย
 */
export function PartsHistoryFields({ rule, value, onChange, saved, requiredText = 'ต้องกรอกครบก่อนเข้าสต็อก' }: {
  rule: PartsRule;
  value: PartsForm;
  onChange: (next: PartsForm) => void;
  /** ที่บันทึกไว้กับเครื่องนี้ — สถานะเดิมที่ร้านเลิกใช้แล้วยังเลือกกลับได้ */
  saved?: PartsHistory | null;
  requiredText?: string;
}) {
  if (rule.failed) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
        โหลดรายการอะไหล่ของรุ่นนี้ไม่ได้
        <button type="button" onClick={rule.retry} className="min-h-[2.5rem] rounded-md border border-amber-500 bg-white px-3 font-medium">ลองใหม่</button>
      </div>
    );
  }
  if (rule.loading) return <p className="text-xs text-slate-500">กำลังโหลดรายการอะไหล่ของรุ่นนี้…</p>;
  if (rule.supported.length === 0) return null;

  const set = (part: PhonePart, patch: Partial<PartInput>) =>
    onChange({ ...value, [part]: { ...(value[part] ?? EMPTY), ...patch } });

  return (
    <div role="group" aria-label="ประวัติอะไหล่และการซ่อม" className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="flex items-center gap-1 font-semibold text-slate-700">
            <Wrench className="h-4 w-4 text-emerald-600" aria-hidden /> ประวัติอะไหล่และการซ่อม
            <span className={`text-xs font-medium ${rule.required ? 'text-red-600' : 'text-slate-500'}`}>
              {rule.required ? `* ${requiredText}` : '(ไม่บังคับ)'}
            </span>
          </span>
          <p className="text-xs text-slate-500">ดูในเครื่อง: การตั้งค่า &gt; ทั่วไป &gt; เกี่ยวกับ</p>
        </div>
        <button type="button" onClick={() => onChange(allNoRecord(rule.supported, value))}
                className="inline-flex min-h-[2.5rem] items-center gap-1 rounded-md border border-emerald-500 bg-white px-3 text-xs font-semibold text-emerald-700 hover:bg-emerald-50">
          <CheckCheck className="h-4 w-4" aria-hidden /> ไม่มีประวัติซ่อมทุกชิ้น
        </button>
      </div>

      {rule.supported.map((part) => {
        const input = value[part] ?? EMPTY;
        const needsReason = input.status === 'CANNOT_CHECK' && !input.note.trim();
        return (
          // ชื่อชิ้นอยู่บนช่องเสมอ · ช่องหมายเหตุขึ้นบรรทัดใหม่เองเมื่อหน้าต่างแคบ
          <div key={part} className="flex flex-wrap items-center gap-1.5">
            <span className="w-full text-xs font-semibold text-slate-600">{PART_LABEL[part]}</span>
            <select aria-label={`สถานะ${PART_LABEL[part]}`} value={input.status}
                    onChange={(e) => set(part, { status: e.target.value as PartStatus | '' })}
                    className={`input min-h-[2.5rem] py-1 text-sm sm:w-52 ${input.status ? TONE[partStatus(input.status).tone] : ''}`}>
              <option value="">— เลือก —</option>
              {statusesFor(saved?.items.find((i) => i.part === part)?.status, input.status)
                .map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
            <input aria-label={`หมายเหตุ${PART_LABEL[part]}`} aria-invalid={needsReason || undefined} maxLength={120}
                   placeholder={input.status === 'CANNOT_CHECK' ? 'เหตุผลที่ตรวจไม่ได้ (ต้องกรอก)' : 'หมายเหตุ (ไม่บังคับ)'}
                   className={`input min-h-[2.5rem] py-1 text-sm sm:w-auto sm:min-w-[9rem] sm:flex-1 ${needsReason ? 'border-red-500' : ''}`}
                   value={input.note} onChange={(e) => set(part, { note: e.target.value })} />
          </div>
        );
      })}
    </div>
  );
}
