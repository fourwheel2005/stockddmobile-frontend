import { useEffect, useState } from 'react';
import { FilePen } from 'lucide-react';
import { useMoneyControl } from '@/hooks/useMoneyControl';
import type { PaymentItem } from '@/lib/corrections/payment';
import { bahtText } from '@/lib/corrections/money';
import { useAuthStore } from '@/stores/authStore';
import { CorrectionDialog } from './CorrectionDialog';
import { PaymentCorrectionModal } from './PaymentCorrectionModal';

/** แก้เงินมัดจำ งานซ่อม รายการเก๊ะ ได้ไหม: ADMIN และเปิดสวิตช์ (O1–O4) */
export function useCanCorrectPayments(): boolean {
  const isAdmin = useAuthStore((s) => s.hasRole('ADMIN'));
  return useMoneyControl().otherCorrection && isAdmin;
}

/** ปุ่ม "แก้" ของรายการหนึ่ง · แก้ไม่ได้ = บอกเหตุผลแทน · ผู้เรียกตรวจ useCanCorrectPayments ก่อน */
export function CorrectPaymentButton({ item, onOpen }: { item: PaymentItem; onOpen: () => void }) {
  if (!item.correctable.allowed) {
    return <span className="text-[11px] font-normal text-slate-500">แก้ไม่ได้: {item.correctable.why ?? 'ระบบไม่ให้แก้'}</span>;
  }
  return (
    <button type="button" onClick={onOpen}
            className="relative inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-brand-700 hover:bg-brand-50">
      <FilePen className="h-3.5 w-3.5" aria-hidden /> แก้ยอด<span className="sr-only"> {item.target.title} {item.target.what}</span>
    </button>
  );
}

/** เลือกรายการที่จะแก้ แล้วแก้ต่อในหน้าต่างเดียวกัน — ใช้กับงานซ่อม และรายการเก๊ะของกะในประวัติ */
export function PaymentCorrectionList({ title, items, onClose }: { title: string; items: PaymentItem[]; onClose: () => void }) {
  const [picked, setPicked] = useState<PaymentItem | null>(null);
  // ปุ่ม "แก้ยอด" ในรายการหายไปตอนเปิดหน้าต่างแก้ → ปิดแล้วโฟกัสต้องกลับไปที่ปุ่มของหน้า
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  useEffect(() => () => { if (opener?.isConnected) opener.focus(); }, [opener]);

  if (picked) {
    const latest = items.find((i) => i.target.doc.id === picked.target.doc.id) ?? picked;
    return <PaymentCorrectionModal target={latest.target} onClose={onClose} />;
  }
  return (
    <CorrectionDialog title={title} step="DONE" busy={false} onClose={onClose}
                      footer={<button type="button" className="btn-secondary" onClick={onClose}>ปิด</button>}>
      {items.length === 0 ? <p className="text-sm text-slate-500">ไม่มีรายการที่แก้ได้</p> : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {items.map((i) => (
            <li key={i.target.doc.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2 text-sm">
              <span className="min-w-0 break-words text-slate-700">
                {i.target.direction && <span className="font-medium">{i.target.title.replace('รายการเก๊ะ ', '')} · </span>}{i.target.what}
              </span>
              <span className="ml-auto flex flex-wrap items-center gap-2">
                <span className="tabular-nums font-semibold">{i.target.direction === 'OUT' ? '−' : ''}{bahtText(i.target.amount)}</span>
                <CorrectPaymentButton item={i} onOpen={() => setPicked(i)} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </CorrectionDialog>
  );
}
