import { FilePen, TriangleAlert } from 'lucide-react';
import type { Correction } from '@/api/corrections';
import { useShiftCorrections } from '@/hooks/useShiftCorrections';
import { CorrectionDialog } from './CorrectionDialog';
import { CorrectionEntry } from './CorrectionEntry';
import { Notice } from './fields';

type Shift = ReturnType<typeof useShiftCorrections>;

function Entries({ title, hint, list, place }: { title: string; hint: string; list: Correction[]; place: 'SHIFT' | 'EARLIER' }) {
  if (list.length === 0) return null;
  return (
    <div>
      <div className="bg-slate-50 px-4 py-1.5 text-xs">
        <span className="font-semibold text-slate-700">{title} ({list.length})</span>
        <span className="ml-1.5 text-slate-500">{hint}</span>
      </div>
      <ul className="divide-y divide-slate-100">{list.map((c) => <CorrectionEntry key={c.id} c={c} place={place} />)}</ul>
    </div>
  );
}

function CorrectedBillsList({ shift }: { shift: Shift }) {
  const { list, problem } = shift;
  if (problem) {
    return (
      <p role="alert" className="px-4 py-3 text-sm text-red-700">
        โหลดรายการไม่สำเร็จ: {problem}
        <button type="button" className="ml-2 font-semibold underline" onClick={shift.retry}>ลองใหม่</button>
      </p>
    );
  }
  if (!list) return <p className="px-4 py-3 text-sm text-slate-500">กำลังโหลด…</p>;
  if (list.total === 0) return <p className="px-4 py-3 text-sm text-slate-500">ไม่มีบิลที่ถูกแก้</p>;
  return (
    <>
      <Entries title="ของกะนี้" hint="รวมในเงินที่ควรมีแล้ว" list={list.own} place="SHIFT" />
      <Entries title="ของกะก่อน แก้ระหว่างกะนี้" hint="ไม่รวมในเงินที่ต้องนับ" list={list.earlier} place="EARLIER" />
    </>
  );
}

/** หัวข้อ "บิลที่ถูกแก้" ในหน้าปิดเก๊ะ (C3, C4) */
export function CorrectedBillsSection({ shift }: { shift: Shift }) {
  if (!shift.show) return null;
  return (
    <section className="card">
      <h3 className="card-header"><FilePen className="inline h-4 w-4 align-[-2px]" /> บิลที่ถูกแก้</h3>
      {shift.list?.sending && (
        <div className="p-3">
          <Notice role="status" icon={TriangleAlert}>มีรายการที่กำลังแก้ รอผลก่อนแล้วจึงปิดเก๊ะ เงินที่ควรมีอาจเปลี่ยน</Notice>
        </div>
      )}
      <CorrectedBillsList shift={shift} />
    </section>
  );
}

/** ดูบิลที่ถูกแก้ของกะในประวัติเก๊ะ (C5) */
export function ShiftCorrectionsModal({ sessionId, sessionNo, onClose }: { sessionId: string; sessionNo: string; onClose: () => void }) {
  const shift = useShiftCorrections(sessionId);
  return (
    <CorrectionDialog title={`บิลที่ถูกแก้ กะ ${sessionNo}`} step="DONE" busy={false} onClose={onClose}
                      footer={<button type="button" className="btn-secondary" onClick={onClose}>ปิด</button>}>
      <div className="overflow-hidden rounded-lg border border-slate-200"><CorrectedBillsList shift={shift} /></div>
    </CorrectionDialog>
  );
}
