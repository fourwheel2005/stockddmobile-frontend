import { CheckCircle2, Clock3, XCircle } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { correctionsApi, type BillCorrectionResult, type CorrectionWarning } from '@/api/corrections';
import type { SalesOrderResponse } from '@/types/api';
import { ChangeRow } from './BeforeAfter';
import { Notice } from './fields';
import { ReprintReceiptButton } from './ReprintReceiptButton';

/** ผลหลังยืนยัน — "กำลังแก้" เปลี่ยนเป็นผลจริงเองเมื่อระบบสินเชื่อตอบ */
export function BillCorrectionDone({ order, result, warnings }: {
  order: SalesOrderResponse; result: BillCorrectionResult;
  /** คำเตือนที่เห็นก่อนยืนยัน — ย้ำอีกครั้งเพราะบางข้อต้องทำต่อ เช่นเซ็นสัญญาใหม่ (S7) */
  warnings: CorrectionWarning[];
}) {
  const history = useQuery({
    queryKey: ['order-corrections', order.id], queryFn: () => correctionsApi.ofBill(order.id),
    enabled: result.state === 'SENDING',
  });
  const correction = history.data?.find((c) => c.id === result.correction.id) ?? result.correction;

  if (correction.state === 'SENDING') {
    return (
      <Notice role="status" tone="info" icon={Clock3}>
        <div className="font-semibold">กำลังแก้</div>
        <div className="mt-0.5 text-xs">
          ส่งยอดใหม่ไปที่ระบบสินเชื่อแล้ว แต่ยังไม่ได้คำตอบ ระบบถามต่อให้เองจนรู้ผล ปิดหน้าต่างนี้ได้
          ระหว่างนี้แก้ซ้ำ ยกเลิก หรือรับคืนบิลนี้ไม่ได้
        </div>
      </Notice>
    );
  }
  if (correction.state === 'REFUSED') {
    return (
      <Notice role="alert" tone="bad" icon={XCircle}>
        <div className="font-semibold">ไม่ได้แก้ บิลยังเป็นยอดเดิม</div>
        <div className="mt-0.5">{correction.problem ?? 'ระบบสินเชื่อไม่ให้แก้'}</div>
      </Notice>
    );
  }
  return (
    <>
      <Notice role="status" tone="good" icon={CheckCircle2}>
        <div className="font-semibold">แก้บิล {order.billNo} แล้ว (แก้ไขครั้งที่ {correction.editNo})</div>
        <div className="mt-1.5 space-y-1">{correction.changes.map((c) => <ChangeRow key={c.label} {...c} />)}</div>
      </Notice>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
        <span>ใบเสร็จที่ลูกค้าถืออยู่เป็นยอดเดิม</span>
        <ReprintReceiptButton order={order} />
      </div>
      {warnings.map((w) => <Notice key={w.message} role="note">{w.message}</Notice>)}
    </>
  );
}
