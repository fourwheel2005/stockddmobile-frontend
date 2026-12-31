import { useEffect, useId, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { FilePen } from 'lucide-react';
import { correctionsApi } from '@/api/corrections';
import { extractErrorMessage } from '@/api/client';
import { useMoneyControl } from '@/hooks/useMoneyControl';
import { readPrefill, type BillPrefill } from '@/lib/corrections/billCorrection';
import { useAuthStore } from '@/stores/authStore';
import type { SalesOrderResponse } from '@/types/api';
import { BillCorrectionModal } from './BillCorrectionModal';

/**
 * ปุ่ม "แก้ไขบิล" ของหน้าบิล (FIX-251) — เฉพาะ ADMIN และเมื่อร้านเปิดสวิตช์
 * ระบบสินเชื่อลิงก์มาที่ `?edit=1&down=…&monthly=…&months=…` ได้ (D3) — ใครเปิดลิงก์แล้วแก้ไม่ได้ บอกเหตุผล
 */
export function BillCorrectionAction({ order }: { order: SalesOrderResponse }) {
  const isAdmin = useAuthStore((s) => s.hasRole('ADMIN'));
  const control = useMoneyControl();
  const [params] = useSearchParams();
  if (isAdmin && control.billCorrection) return <CorrectionButton order={order} />;
  if (params.get('edit') !== '1' || !control.ready) return null;
  return (
    <p role="status" className="text-right text-xs font-medium text-red-700">
      {!isAdmin ? 'แก้ไขบิลได้เฉพาะ ADMIN'
        : <>ยังไม่ได้เปิดสวิตช์ "แก้บิล" เปิดได้ที่หน้า <Link to="/store-profile" className="underline">ข้อมูลร้าน</Link></>}
    </p>
  );
}

const LINK_PARAMS = ['edit', 'down', 'monthly', 'months'];

function CorrectionButton({ order }: { order: SalesOrderResponse }) {
  const reasonId = useId();
  const [params, setParams] = useSearchParams();
  const linked = readPrefill(params);
  const used = useRef(false);
  const [open, setOpen] = useState(false);
  const [prefill, setPrefill] = useState<BillPrefill | null>(null);
  const info = useQuery({
    queryKey: ['order-correction', order.id], queryFn: () => correctionsApi.bill(order.id),
    enabled: !order.correctionPending || open,
  });

  // เปิดเองครั้งเดียวต่อลิงก์ · บิลที่แก้ไม่ได้ไม่เปิด (เหตุผลอยู่ข้างปุ่ม)
  const allowed = info.data?.allowed === true;
  useEffect(() => {
    if (used.current || !linked || !allowed || order.correctionPending) return;
    used.current = true;
    setPrefill(linked);
    setOpen(true);
  }, [linked, allowed, order.correctionPending]);

  const close = () => {
    setOpen(false);
    setPrefill(null);
    if (!params.has('edit')) return;
    // เอายอดในลิงก์ออก — Refresh แล้วหน้าต่างไม่เด้งขึ้นมาอีก
    const rest = new URLSearchParams(params);
    for (const name of LINK_PARAMS) rest.delete(name);
    setParams(rest, { replace: true });
  };

  // กำลังแก้: หน้าบิลมีป้ายอธิบายอยู่แล้ว ปุ่มไม่ต้องบอกซ้ำ
  const reason = allowed ? null
    : info.isError ? extractErrorMessage(info.error)
      : !info.data ? 'กำลังตรวจว่าแก้ได้ไหม…'
        : info.data.blocked ?? info.data.contractProblem ?? 'บิลนี้แก้ไม่ได้';
  const retry = info.isError || (info.data && !allowed && info.data.contractProblem);

  return (
    <>
      {!order.correctionPending && (
        <div className="flex max-w-sm flex-col items-end gap-1">
          <button type="button" className="btn-secondary px-3 py-1.5" disabled={!allowed} aria-describedby={reason ? reasonId : undefined}
                  onClick={() => { setOpen(true); void info.refetch(); }}>
            <FilePen className="h-4 w-4" /> แก้ไขบิล
          </button>
          {reason && (
            <p id={reasonId} className={`text-right text-xs ${linked && info.data ? 'font-medium text-red-700' : 'text-slate-500'}`}>
              {reason}
              {retry && (
                <button type="button" className="ml-1.5 font-semibold text-brand-700 underline" disabled={info.isFetching}
                        onClick={() => void info.refetch()}>ลองใหม่</button>
              )}
            </p>
          )}
        </div>
      )}
      {open && info.data && <BillCorrectionModal order={order} info={info.data} prefill={prefill} onClose={close} />}
    </>
  );
}
