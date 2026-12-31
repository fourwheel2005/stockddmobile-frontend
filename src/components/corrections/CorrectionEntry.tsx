import type { Correction } from '@/api/corrections';
import { contractsText, DOC_LABEL, drawerText, noteText, varianceText } from '@/lib/corrections/labels';
import { formatDateTime } from '@/lib/format';
import { ChangeRow } from './BeforeAfter';

const STATE = {
  APPLIED: null,
  SENDING: { text: 'กำลังแก้', cls: 'badge-amber' },
  REFUSED: { text: 'ไม่ได้แก้', cls: 'badge-red' },
} as const;

/**
 * การแก้หนึ่งครั้ง: ครั้งที่ เวลา ผู้แก้ เดิม → ใหม่ ผลต่อเก๊ะ สัญญา หมายเหตุ (H1, C3)
 * - DOCUMENT = ในหน้าของบิลนั้นเอง
 * - SHIFT = ในสรุปกะของเอกสารนั้น · EARLIER = เอกสารของกะก่อน จึงบอกเลขกะด้วย
 */
export function CorrectionEntry({ c, place }: { c: Correction; place: 'DOCUMENT' | 'SHIFT' | 'EARLIER' }) {
  const state = STATE[c.state];
  const contracts = contractsText(c);
  const applied = c.state === 'APPLIED';
  return (
    <li className="space-y-1.5 px-4 py-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <span className="font-semibold text-slate-800">
          {place !== 'DOCUMENT' && <>{DOC_LABEL[c.docType]} {c.docNo} · </>}
          {c.state === 'REFUSED' ? 'ขอแก้ยอดเงิน' : `แก้ไขครั้งที่ ${c.editNo}`}
          {state && <span className={`${state.cls} ml-1.5`}>{state.text}</span>}
        </span>
        <span className="text-xs text-slate-500">{formatDateTime(c.at)} · {c.by}</span>
      </div>
      <div className="space-y-1">{c.changes.map((x) => <ChangeRow key={x.label} {...x} />)}</div>
      {applied && (
        <p className="text-xs text-slate-600">
          {place === 'SHIFT' || !c.sessionNo ? '' : `กะ ${c.sessionNo}${c.sessionClosed ? ' (ปิดแล้ว)' : ''} · `}{drawerText(c.cashDelta)}
          {place !== 'SHIFT' && c.sessionClosed && c.varianceBefore != null && c.varianceAfter != null
            && ` · ขาด/เกิน ${varianceText(c.varianceBefore)} → ${varianceText(c.varianceAfter)}`}
        </p>
      )}
      {contracts && <p className="text-xs text-slate-600">{contracts}</p>}
      {c.state === 'SENDING' && <p className="text-xs text-amber-800">รอคำตอบจากระบบสินเชื่อ ยอดยังไม่เปลี่ยน</p>}
      {c.state === 'REFUSED' && <p className="text-xs text-red-700">ยอดยังเป็นยอดเดิม{c.problem ? `: ${c.problem}` : ''}</p>}
      {(place === 'DOCUMENT' || c.note?.trim()) && <p className="text-xs text-slate-500">หมายเหตุ: {noteText(c.note)}</p>}
    </li>
  );
}
