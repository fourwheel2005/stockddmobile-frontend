import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock3, History, XCircle } from 'lucide-react';
import { correctionsApi } from '@/api/corrections';
import { extractErrorMessage } from '@/api/client';
import { useMoneyControl } from '@/hooks/useMoneyControl';
import { refreshAfterCorrection } from '@/lib/corrections/refresh';
import { useAuthStore } from '@/stores/authStore';
import type { SalesOrderResponse } from '@/types/api';
import { CorrectionEntry } from './CorrectionEntry';
import { Notice } from './fields';
import { ReprintReceiptButton } from './ReprintReceiptButton';

const historyOf = (orderId: string) => ({ queryKey: ['order-corrections', orderId], queryFn: () => correctionsApi.ofBill(orderId) });

/**
 * "กำลังแก้" บนหน้าบิล (S3) — อยู่จนรู้ผล แล้วบอกผลให้คนที่รออยู่
 * หน้าบิลเป็นคนถามซ้ำ (refetchInterval ของ order-detail) ที่นี่รอดูว่าสถานะเปลี่ยน
 */
export function CorrectionPendingNotice({ order }: { order: SalesOrderResponse }) {
  const qc = useQueryClient();
  const pending = order.correctionPending === true;
  const [waited, setWaited] = useState(pending);   // เห็นว่ากำลังแก้ตอนเปิดหน้านี้อยู่
  const before = useRef(pending);
  const history = useQuery({ ...historyOf(order.id), enabled: waited });

  useEffect(() => {
    if (pending) setWaited(true);
    else if (before.current) refreshAfterCorrection(qc);   // เก๊ะ ประวัติ และรายการบิลเปลี่ยนตามผล
    before.current = pending;
  }, [pending, qc]);

  if (pending) {
    return (
      <Notice role="status" icon={Clock3}>
        <div className="font-semibold">กำลังแก้</div>
        <div className="mt-0.5">
          ส่งยอดใหม่ไปที่ระบบสินเชื่อแล้ว กำลังรอคำตอบ ระหว่างนี้แก้ซ้ำ ยกเลิก รับคืน หรือเปลี่ยนเครื่องของบิลนี้ไม่ได้ · หน้านี้อัปเดตเองเมื่อรู้ผล
        </div>
      </Notice>
    );
  }
  const latest = waited ? history.data?.[0] : undefined;
  if (latest?.state === 'APPLIED') {
    return (
      <Notice role="status" tone="good" icon={CheckCircle2}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold">แก้บิลเสร็จแล้ว (แก้ไขครั้งที่ {latest.editNo})</span>
          <ReprintReceiptButton order={order} />
        </div>
      </Notice>
    );
  }
  if (latest?.state === 'REFUSED') {
    return (
      <Notice role="alert" tone="bad" icon={XCircle}>
        <div className="font-semibold">ไม่ได้แก้ บิลยังเป็นยอดเดิม</div>
        <div className="mt-0.5">{latest.problem ?? 'ระบบสินเชื่อไม่ให้แก้'}</div>
      </Notice>
    );
  }
  return null;
}

/** ประวัติแก้ยอดเงินของบิล (H2) — ไม่เคยแก้ = ไม่มีการ์ด หน้าเหมือนเดิม */
export function BillCorrectionHistory({ order }: { order: SalesOrderResponse }) {
  const canRead = useAuthStore((s) => s.hasRole('ADMIN', 'MANAGER', 'STAFF'));
  const isAdmin = useAuthStore((s) => s.hasRole('ADMIN'));
  const control = useMoneyControl();
  const corrected = (order.correctionCount ?? 0) > 0 || order.correctionPending === true;
  const history = useQuery({
    ...historyOf(order.id),
    enabled: canRead && (corrected || (isAdmin && control.billCorrection)),   // ADMIN เห็นครั้งที่ระบบสินเชื่อไม่ให้แก้ด้วย
  });
  const list = history.data ?? [];
  if (list.length === 0 && !(corrected && history.isError)) return null;
  return (
    <div className="card">
      <div className="card-header"><History className="inline h-4 w-4 align-[-2px]" /> ประวัติแก้ยอดเงิน</div>
      {history.isError && list.length === 0
        ? (
          <p className="px-4 py-3 text-sm text-red-700">
            โหลดประวัติแก้ยอดเงินไม่สำเร็จ: {extractErrorMessage(history.error)}
            <button type="button" className="ml-2 font-semibold underline" onClick={() => void history.refetch()}>ลองใหม่</button>
          </p>
        )
        : <ul className="divide-y divide-slate-100">{list.map((c) => <CorrectionEntry key={c.id} c={c} place="DOCUMENT" />)}</ul>}
    </div>
  );
}
