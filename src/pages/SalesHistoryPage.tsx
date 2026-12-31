import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Receipt, Printer, Landmark, CheckCircle2, Clock, XCircle, PackageCheck, Search, Wrench, FileText, FileMinus2, CalendarClock, Store } from 'lucide-react';
import { posApi } from '@/api/pos';
import { repairApi } from '@/api/repair';
import { SalesCalendar } from '@/components/SalesCalendar';
import { extractErrorMessage } from '@/api/client';
import { useAuthStore } from '@/stores/authStore';
import { useBranchStore } from '@/stores/branchStore';
import { ReceiptPrintView } from '@/components/ReceiptPrintView';
import { BillRefundButtons, useBillRefundFlow } from '@/components/sales/BillRefundFlow';
import { TaxInvoiceModal } from '@/components/TaxInvoiceModal';
import { ShippingLabelModal } from '@/components/ShippingLabelModal';
import { SecurityCodeModal } from '@/components/SecurityCodeModal';
import { EditSaleDateModal } from '@/components/EditSaleDateModal';
import { isContractBill } from '@/lib/pos/contractPayment';
import { usePrinter } from '@/hooks/usePrinter';
import { printAndConfirmReceipt } from '@/lib/printer/browserPrintConfirmation';
import { formatTHB, formatDateTime } from '@/lib/format';
import { CORRECTION_PENDING_REASON, returnBadge } from '@/lib/pos/billRefund';
import { currentBill } from '@/lib/pos/currentBill';
import { shopDayKey } from '@/lib/datetime';
import type { FinancePayoutStatus, RepairStatus, RepairTicket, SalesOrderResponse, SalesOrderStatus } from '@/types/api';
import { FINANCE_PARTNER_LABEL } from '@/types/api';
import { useDraftState } from '@/hooks/useDraftState';

// ─── งานซ่อม (รวมเข้าประวัติการขาย FIX-084) ────────────────────────────
const REPAIR_STATUS: Record<RepairStatus, { label: string; cls: string }> = {
  RECEIVED:    { label: 'รับเข้า',       cls: 'badge-slate' },
  IN_PROGRESS: { label: 'กำลังซ่อม',     cls: 'badge-blue' },
  DONE:        { label: 'ซ่อมเสร็จ',     cls: 'badge-green' },
  PICKED_UP:   { label: 'รับเครื่องแล้ว', cls: 'badge-green' },
  CANCELLED:   { label: 'ยกเลิก',        cls: 'badge-red' },
};

/** วันทำการของร้าน (Asia/Bangkok) แบบ YYYY-MM-DD สำหรับเทียบกับวันที่เลือกจากปฏิทิน */
const localDay = shopDayKey;

function repairMatches(r: RepairTicket, q: string): boolean {
  const s = q.toLowerCase();
  return [r.ticketNo, r.customerName, r.customerPhone, r.deviceModel, r.deviceBrand]
    .filter(Boolean)
    .some((v) => (v as string).toLowerCase().includes(s));
}

type HistoryRow =
  | { kind: 'SALE'; date: string; sale: SalesOrderResponse }
  | { kind: 'REPAIR'; date: string; repair: RepairTicket };

const FINANCE_BADGE_STYLE: Record<FinancePayoutStatus, { cls: string; icon: typeof Clock }> = {
  PENDING:  { cls: 'bg-amber-100 text-amber-800',  icon: Clock },
  APPROVED: { cls: 'bg-sky-100 text-sky-800',      icon: Clock },
  RECEIVED: { cls: 'bg-emerald-100 text-emerald-800', icon: CheckCircle2 },
  DECLINED: { cls: 'bg-red-100 text-red-700',      icon: XCircle },
};

function FinanceBadge({ order }: { order: SalesOrderResponse }) {
  if (!order.financePartner || !order.financePayoutStatus) return null;
  const style = FINANCE_BADGE_STYLE[order.financePayoutStatus];
  const Icon = style.icon;
  return (
    <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${style.cls}`}
          title={`${FINANCE_PARTNER_LABEL[order.financePartner]} — ${order.financePayoutStatus}`}>
      <Landmark className="h-3 w-3" />
      {FINANCE_PARTNER_LABEL[order.financePartner]}
      <Icon className="h-3 w-3" />
    </span>
  );
}

/** ช่องปุ่มท้ายแถว: ติดขอบขวาเวลาเลื่อนตาราง + เงาแบ่งจากคอลัมน์ที่ไหลอยู่ข้างใต้ */
const ACTION_CELL = 'sticky right-0 z-[1] px-3 shadow-[-8px_0_8px_-8px_rgba(15,23,42,0.25)]';

const STATUS_BADGE: Record<SalesOrderStatus, string> = {
  DRAFT: 'badge-slate',
  PAID: 'badge-green',
  CANCELLED: 'badge-red',
  REFUNDED: 'badge-amber',
};

const STATUS_LABEL: Record<SalesOrderStatus, string> = {
  DRAFT: 'ยังไม่ปิดบิล',
  PAID: 'จ่ายแล้ว',
  CANCELLED: 'ยกเลิก',
  REFUNDED: 'ยกเลิกบิลแล้ว',   // FIX-232: ยกเลิก/ใบลดหนี้/ผ่อนคืนเครื่อง — ไม่มีเงินคืนในระบบแล้ว
};

export function SalesHistoryPage() {
  const draftScope = 'sales.page:';   // FIX-242: ร่างอัตโนมัติ (รอด Refresh)
  const qc = useQueryClient();
  // ทุก role กดได้ แต่ต้องผ่านรหัสความปลอดภัยของร้านเสมอ (FIX-103) — backend บังคับซ้ำอีกชั้น
  const canRefund = useAuthStore((s) => s.hasRole('ADMIN', 'MANAGER', 'STAFF'));
  const canEditSaleDate = useAuthStore((s) => s.hasRole('ADMIN', 'MANAGER'));
  const [page, setPage] = useState(0);
  const [status, setStatus] = useDraftState<SalesOrderStatus | ''>(`${draftScope}status`, '');
  const [day, setDay] = useDraftState<string | null>(`${draftScope}day`, null);   // วันที่เลือกจากปฏิทิน (YYYY-MM-DD)
  const [search, setSearch] = useDraftState(`${draftScope}search`, '');              // input ดิบ
  const [q, setQ] = useDraftState(`${draftScope}q`, '');                        // debounced → ส่ง query
  const [printOrder, setPrintOrder] = useState<{
    order: SalesOrderResponse;
    duplicate: boolean;
  } | null>(null);
  // FIX-150: ออกใบกำกับภาษีเต็มรูปแบบ (บิล PAID)
  const [taxInvoiceFor, setTaxInvoiceFor] = useDraftState<SalesOrderResponse | null>(`${draftScope}taxInvoiceFor`, null);
  const [shippingLabelFor, setShippingLabelFor] = useState<SalesOrderResponse | null>(null);
  const [dateEditOrder, setDateEditOrder] = useState<SalesOrderResponse | null>(null);
  const [pendingDateEdit, setPendingDateEdit] =
    useState<{ order: SalesOrderResponse; saleDate: string; reason: string } | null>(null);
  // ยกเลิกบิล/คืนเงิน/ใบลดหนี้/รับเครื่องคืน — ขั้นตอนเดียวกับหน้ารายละเอียดบิล (FIX-228)
  const refundFlow = useBillRefundFlow();

  // debounce คำค้น (เลขบิล/ลูกค้า)
  useEffect(() => {
    const t = setTimeout(() => { setQ(search.trim()); setPage(0); }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const activeBranchId = useBranchStore((s) => s.activeBranchId);
  const { data, isLoading } = useQuery({
    queryKey: ['sales-orders', { page, status, day, q, activeBranchId }],
    queryFn: () => posApi.listOrders({
      page, size: 50,
      status: status || undefined,
      branchId: activeBranchId || undefined,   // กรองตามสาขาที่เลือก (Phase 2C)
      from: day || undefined,
      to: day || undefined,
      q: q || undefined,
    }),
    // FIX-251: มีบิลที่รอระบบสินเชื่อตอบ → ดูใหม่เรื่อยๆ จนรู้ผล
    refetchInterval: (query) => (query.state.data?.content.some((o) => o.correctionPending) ? 15_000 : false),
  });

  // งานซ่อม — แทรกในหน้าแรกเมื่อดู "ทุกสถานะ" (ไม่กรองสถานะบิลขาย). ดึงมาชุดเดียวแล้วกรอง client-side
  const showRepairs = page === 0 && !status;
  const { data: repairData } = useQuery({
    queryKey: ['repair-tickets', 'history-merge'],
    queryFn: () => repairApi.list({ size: 200 }),
    enabled: showRepairs,
  });

  // รวม ขาย + ซ่อม → เรียงตามวันล่าสุด (ISO เรียงตามตัวอักษรได้เลย)
  const rows: HistoryRow[] = [
    ...(data?.content ?? []).map((s): HistoryRow => ({
      kind: 'SALE', date: s.saleDate ?? s.closedAt ?? s.createdAt, sale: s,
    })),
    ...(showRepairs ? (repairData?.content ?? []) : [])
      .filter((r) => !day || localDay(r.receivedAt) === day)
      .filter((r) => !q || repairMatches(r, q))
      .map((r): HistoryRow => ({ kind: 'REPAIR', date: r.receivedAt, repair: r })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  const printer = usePrinter();

  const updateSaleDate = useMutation({
    mutationFn: ({ id, saleDate, reason, securityCode }:
      { id: string; saleDate: string; reason: string; securityCode: string }) =>
      posApi.updateSaleDate(id, saleDate, reason, securityCode),
    onSuccess: (order) => {
      toast.success(`แก้วันที่ขายบิล ${order.billNo} แล้ว`);
      qc.invalidateQueries({ queryKey: ['sales-orders'] });
      qc.invalidateQueries({ queryKey: ['sales-calendar'] });
      qc.invalidateQueries({ queryKey: ['cash-session'] });
      qc.invalidateQueries({ queryKey: ['cash-register-history'] });
      qc.invalidateQueries({ queryKey: ['cash-register-summary'] });
    },
    onError: (error) => toast.error(extractErrorMessage(error)),
  });

  /** Backend เลือกต้นฉบับ/สำเนาจาก audit; HTML fallback ใช้บิลแถวเดียวกับที่กดเสมอ */
  const handlePrint = async (order: SalesOrderResponse) => {
    try {
      await printer.printReceipt(order.id, {
        openDrawer: false,
        browserPrint: async ({ duplicate, correctionCount }) => {
          setPrintOrder({ order: await currentBill(order, correctionCount), duplicate });
          await new Promise((resolve) => setTimeout(resolve, 150));
          printAndConfirmReceipt();
        },
      });
    } catch {
      // usePrinter แสดง error และบันทึก FAILED ใน job เดียวกันแล้ว
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 page-title">
            <Receipt className="h-6 w-6 text-brand-600" /> ประวัติการขาย (Sales History)
          </h1>
          <p className="text-sm text-slate-500">บิลขายทุกผู้ขายในสาขาที่เลือก + งานซ่อม (<Wrench className="inline h-4 w-4 align-[-2px]" />) รวมในไทม์ไลน์เดียว</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {/* ค้นหาเลขบิล / ลูกค้า */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              className="input w-56 pl-8"
              placeholder="ค้นหาเลขบิล / ชื่อลูกค้า / IMEI / Serial"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {/* ปฏิทินยอดขาย — มาร์กวันที่มีการขาย */}
          <SalesCalendar selected={day} onSelect={(d) => { setDay(d); setPage(0); }} />
          {/* สถานะ */}
          <select className="input w-40" value={status}
                  onChange={(e) => { setStatus(e.target.value as SalesOrderStatus | ''); setPage(0); }}>
            <option value="">ทุกสถานะ</option>
            <option value="PAID">จ่ายแล้ว</option>
            <option value="REFUNDED">ยกเลิกบิลแล้ว</option>
            <option value="DRAFT">ยังไม่ปิด</option>
            <option value="CANCELLED">ยกเลิก</option>
          </select>
        </div>
      </div>

      <div className="card">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-2.5">เลขที่บิล</th>
                <th className="px-5 py-2.5">ลูกค้า</th>
                <th className="px-5 py-2.5 text-right">รายการ</th>
                <th className="px-5 py-2.5 text-right">ยอดสุทธิ</th>
                <th className="px-5 py-2.5">วิธีชำระ</th>
                <th className="px-5 py-2.5">สถานะ</th>
                <th className="px-5 py-2.5">ผู้ขาย</th>
                <th className="px-5 py-2.5">วันที่</th>
                {/* FIX-228: คอลัมน์ปุ่มติดขวาเสมอ — ตารางกว้างกว่าจอ iPad ปุ่มคืนเงินเคยหลุดขอบขวาจนมองไม่เห็น */}
                <th className={`${ACTION_CELL} bg-slate-50 py-2.5 text-right`}>จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading && (
                <tr><td colSpan={9} className="px-5 py-8 text-center text-slate-400">กำลังโหลด...</td></tr>
              )}
              {rows.map((row) => row.kind === 'SALE' ? (
                <tr key={row.sale.id} className="group hover:bg-slate-50">
                  <td className="px-5 py-3">
                    <Link to={`/pos/orders/${row.sale.id}`} className="font-mono font-semibold text-brand-700 hover:underline">
                      {row.sale.billNo}
                    </Link>
                    {row.sale.branchName && (
                      <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500"><Store className="inline h-4 w-4 align-[-2px]" /> {row.sale.branchName}</span>
                    )}
                    {row.sale.taxInvoiceNo && (
                      <span className="ml-1.5 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">
                        TIV {row.sale.taxInvoiceNo}
                      </span>
                    )}
                    {row.sale.creditNoteNo && (
                      <span className="ml-1.5 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">
                        CN {row.sale.creditNoteNo}
                      </span>
                    )}
                    {/* FinanceBadge ซ่อนชั่วคราว — ร้านผ่อนเอง ไม่ผ่านไฟแนนซ์ */}
                  </td>
                  <td className="px-5 py-3">{row.sale.customerName ?? <span className="text-slate-400">Walk-in</span>}</td>
                  <td className="px-5 py-3 text-right">{row.sale.items.length}</td>
                  <td className="px-5 py-3 text-right font-bold">{formatTHB(row.sale.grandTotal)}</td>
                  <td className="px-5 py-3 text-xs">{row.sale.paymentMethod ?? '-'}</td>
                  <td className="px-5 py-3">
                    <span className={STATUS_BADGE[row.sale.status]}>{STATUS_LABEL[row.sale.status]}</span>
                    {returnBadge(row.sale) && <span className="badge-amber ml-1 whitespace-nowrap">{returnBadge(row.sale)}</span>}
                    {/* FIX-251: ADMIN แก้ยอดเงิน — รายละเอียดอยู่ในหน้าบิล */}
                    {row.sale.correctionPending
                      ? <span className="badge-amber ml-1 whitespace-nowrap">กำลังแก้ยอด</span>
                      : (row.sale.correctionCount ?? 0) > 0
                        && <span className="badge-slate ml-1 whitespace-nowrap">แก้ยอดแล้ว {row.sale.correctionCount} ครั้ง</span>}
                  </td>
                  <td className="px-5 py-3 text-xs">{row.sale.createdBy}</td>
                  <td className="px-5 py-3 text-xs text-slate-500">
                    <div className="flex items-center gap-1">
                      <span>{formatDateTime(row.sale.saleDate ?? row.sale.closedAt ?? row.sale.createdAt)}</span>
                      {canEditSaleDate && (row.sale.status === 'PAID' || row.sale.status === 'REFUNDED')
                        && !isContractBill(row.sale.note) && (
                        <button type="button" className="rounded p-1 text-brand-600 hover:bg-brand-50 disabled:opacity-40"
                                disabled={row.sale.correctionPending}
                                title={row.sale.correctionPending ? CORRECTION_PENDING_REASON : 'แก้วันที่ขาย'} aria-label={`แก้วันที่ขายบิล ${row.sale.billNo}`}
                                onClick={() => setDateEditOrder(row.sale)}>
                          <CalendarClock className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                  <td className={`${ACTION_CELL} bg-white py-3 group-hover:bg-slate-50`}>
                    <div className="flex flex-col items-end gap-1.5">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          className="rounded p-1.5 text-slate-600 hover:bg-slate-100"
                          title="พิมพ์ใบเสร็จ" aria-label={`พิมพ์ใบเสร็จ ${row.sale.billNo}`}
                          onClick={() => handlePrint(row.sale)}>
                          <Printer className="h-4 w-4" />
                        </button>
                        {row.sale.status === 'PAID' && (
                          <button
                            className="rounded p-1.5 text-orange-700 hover:bg-orange-50"
                            title="พิมพ์ป้ายจัดส่ง 10×15 ซม." aria-label={`พิมพ์ป้ายจัดส่ง ${row.sale.billNo}`}
                            onClick={() => setShippingLabelFor(row.sale)}>
                            <PackageCheck className="h-4 w-4" />
                          </button>
                        )}
                        {row.sale.status === 'PAID' && (
                          <button
                            className="rounded p-1.5 text-brand-700 hover:bg-brand-50 disabled:opacity-40"
                            disabled={row.sale.correctionPending}
                            title={row.sale.correctionPending
                              ? CORRECTION_PENDING_REASON
                              : row.sale.taxInvoiceNo
                                ? `พิมพ์ใบกำกับ ${row.sale.taxInvoiceNo}`
                                : 'ออกใบกำกับภาษีเต็มรูปแบบ'}
                            onClick={() => setTaxInvoiceFor(row.sale)}>
                            <FileText className="h-4 w-4" />
                          </button>
                        )}
                        {row.sale.status === 'REFUNDED' && row.sale.creditNoteNo && (
                          <button
                            className="rounded p-1.5 text-violet-700 hover:bg-violet-50"
                            title={`พิมพ์ใบลดหนี้ ${row.sale.creditNoteNo}`}
                            onClick={() => printer.printCreditNote(row.sale.id).catch(() => undefined)}>
                            <FileMinus2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                      {canRefund && <BillRefundButtons order={row.sale} onStart={refundFlow.start} />}
                    </div>
                  </td>
                </tr>
              ) : (
                <tr key={`r-${row.repair.id}`} className="group bg-amber-50/30 hover:bg-amber-50/60">
                  <td className="px-5 py-3">
                    <Link to="/repairs" className="font-mono font-semibold text-amber-700 hover:underline">
                      {row.repair.ticketNo}
                    </Link>
                    <span className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                      <Wrench className="h-3 w-3" /> ซ่อม
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    {row.repair.customerName || <span className="text-slate-400">-</span>}
                    <div className="text-[11px] text-slate-400">
                      {[row.repair.deviceBrand, row.repair.deviceModel].filter(Boolean).join(' ')}
                      {row.repair.reportedSymptom ? ` · ${row.repair.reportedSymptom}` : ''}
                    </div>
                  </td>
                  <td className="px-5 py-3 text-right text-slate-300">—</td>
                  <td className="px-5 py-3 text-right font-bold">
                    {formatTHB(row.repair.repairCost || row.repair.estimatedCost || 0)}
                    {row.repair.depositAmount > 0 && (
                      <div className="text-[11px] font-normal text-slate-400">มัดจำ {formatTHB(row.repair.depositAmount)}</div>
                    )}
                  </td>
                  <td className="px-5 py-3 text-xs">{row.repair.paymentMethod ?? '-'}</td>
                  <td className="px-5 py-3"><span className={REPAIR_STATUS[row.repair.status].cls}>{REPAIR_STATUS[row.repair.status].label}</span></td>
                  <td className="px-5 py-3 text-xs">{row.repair.receivedBy}</td>
                  <td className="px-5 py-3 text-xs text-slate-500">{formatDateTime(row.repair.receivedAt)}</td>
                  <td className={`${ACTION_CELL} bg-[#fffdf5] py-3 group-hover:bg-amber-50`}>
                    <div className="flex items-center justify-end gap-1">
                      <Link to="/repairs" className="inline-flex rounded p-1.5 text-slate-600 hover:bg-slate-100" title="ไปหน้างานซ่อม">
                        <Wrench className="h-4 w-4" />
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
              {!isLoading && rows.length === 0 && (
                <tr><td colSpan={9} className="px-5 py-8 text-center text-slate-400">ยังไม่มีรายการ</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {data && data.totalPages > 1 && (
          <div className="flex items-center justify-between border-t px-5 py-3 text-sm">
            <div>หน้า {data.page + 1} / {data.totalPages}</div>
            <div className="flex gap-2">
              <button className="btn-secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>ก่อนหน้า</button>
              <button className="btn-secondary" disabled={data.last} onClick={() => setPage((p) => p + 1)}>ถัดไป</button>
            </div>
          </div>
        )}
      </div>

      {printOrder && (
        <ReceiptPrintView order={printOrder.order} duplicate={printOrder.duplicate} />
      )}

      {taxInvoiceFor && (
        <TaxInvoiceModal
          order={taxInvoiceFor}
          onClose={() => setTaxInvoiceFor(null)}
          onPrint={(orderId) => printer.printTaxInvoice(orderId, { openDrawer: false })}
        />
      )}

      {shippingLabelFor && (
        <ShippingLabelModal order={shippingLabelFor} onClose={() => setShippingLabelFor(null)} />
      )}

      {dateEditOrder && (
        <EditSaleDateModal order={dateEditOrder} onClose={() => setDateEditOrder(null)}
          onConfirm={(saleDate, reason) => {
            setPendingDateEdit({ order: dateEditOrder, saleDate, reason });
            setDateEditOrder(null);
          }} />
      )}

      {pendingDateEdit && (
        <SecurityCodeModal
          action={`แก้วันที่ขายบิล ${pendingDateEdit.order.billNo}`}
          warning="ประวัติและรายงานยอดขายจะย้ายไปวันที่ใหม่ โดยระบบเก็บวันเดิม ผู้แก้ และเหตุผลไว้ตรวจสอบ"
          pending={updateSaleDate.isPending}
          onClose={() => setPendingDateEdit(null)}
          onConfirm={(securityCode) => updateSaleDate.mutate({
            id: pendingDateEdit.order.id,
            saleDate: pendingDateEdit.saleDate,
            reason: pendingDateEdit.reason,
            securityCode,
          }, { onSuccess: () => setPendingDateEdit(null) })}
        />
      )}

      {refundFlow.modals}
    </div>
  );
}
