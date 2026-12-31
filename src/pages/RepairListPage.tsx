import { Fragment, useMemo, useState } from 'react';
import { RepairWarrantyPicker } from '@/components/RepairWarrantyPicker';
import { repairWarrantyText } from '@/lib/repairWarranty';
import type { RepairWarranty } from '@/lib/repairWarranty';
import { cancelRequest, depositDelta, repairPickupSettlement, REPAIR_MONEY_METHODS, technicianEditBody, type CancelDepositChoice } from '@/lib/repairMoney';
import { useAuthStore } from '@/stores/authStore';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Wrench, Printer, Play, CheckCircle2, HandCoins, Ban, X, Pencil, ReceiptText, Calendar, Cog, FilePen } from 'lucide-react';
import { RepairPartsPicker, linesFromTicket } from '@/components/repair/RepairPartsPicker';
import { REPAIR_PARTS_KEY } from '@/components/repair/RepairPartModals';
import { repairPartsApi } from '@/api/repairParts';
import { repairApi } from '@/api/repair';
import { extractErrorMessage } from '@/api/client';
import { formatTHB, formatDateTime } from '@/lib/format';
import { shopDayKey, formatInShopZone } from '@/lib/datetime';
import { RepairBillPrintView } from '@/components/RepairBillPrintView';
import { printOrchestrator } from '@/lib/printer/PrintOrchestrator';
import { buildRepairSlip, type RepairSlipMode } from '@/lib/escpos/repairEscpos';
import type { PaymentMethod, RepairPartLine, RepairStatus, RepairTicket, UpdateRepairRequest } from '@/types/api';
import { PaymentCorrectionList, useCanCorrectPayments } from '@/components/corrections/PaymentCorrectionList';
import { repairItems } from '@/lib/corrections/payment';
import { ImeiInput } from '@/components/ImeiInput';
import { PhoneInput } from '@/components/PhoneInput';
import { imeiProblem } from '@/lib/imei';
import { phoneProblem } from '@/lib/phone';
import { useDraftLifetime, useDraftState } from '@/hooks/useDraftState';

const STATUS_TH: Record<RepairStatus, string> = {
  RECEIVED: 'รับเครื่อง',
  IN_PROGRESS: 'กำลังซ่อม',
  DONE: 'ซ่อมเสร็จ',
  PICKED_UP: 'รับคืนแล้ว',
  CANCELLED: 'ยกเลิก',
};

const STATUS_BADGE: Record<RepairStatus, string> = {
  RECEIVED: 'badge-blue',
  IN_PROGRESS: 'badge-amber',
  DONE: 'badge-green',
  PICKED_UP: 'badge-slate',
  CANCELLED: 'badge-red',
};

const PAYMENT_OPTIONS: { value: PaymentMethod; label: string }[] = [
  { value: 'CASH', label: 'เงินสด' },
  { value: 'TRANSFER', label: 'โอนเงิน / QR' },
  { value: 'CARD', label: 'บัตรเครดิต/เดบิต' },
];

const FILTERS: { value: RepairStatus | ''; label: string }[] = [
  { value: '', label: 'ทั้งหมด' },
  { value: 'RECEIVED', label: 'รับเครื่อง' },
  { value: 'IN_PROGRESS', label: 'กำลังซ่อม' },
  { value: 'DONE', label: 'ซ่อมเสร็จ' },
  { value: 'PICKED_UP', label: 'รับคืนแล้ว' },
  { value: 'CANCELLED', label: 'ยกเลิก' },
];

export function RepairListPage() {
  const draftScope = 'repairs.page:';   // FIX-242: ร่างอัตโนมัติ (รอด Refresh)
  const qc = useQueryClient();
  // ช่าง (FIX-234): เริ่มซ่อม/ซ่อมเสร็จ/แก้รายละเอียด/ค่าซ่อม — ไม่เห็นมัดจำ ยอดค้าง ค่าช่างนอก ไม่รับคืน/ยกเลิก/พิมพ์
  const isTechnician = useAuthStore((s) => s.user?.role === 'TECHNICIAN');
  const [statusFilter, setStatusFilter] = useDraftState<RepairStatus | ''>(`${draftScope}statusFilter`, '');
  const [doneTarget, setDoneTarget] = useDraftState<RepairTicket | null>(`${draftScope}doneTarget`, null);
  const [pickupTarget, setPickupTarget] = useDraftState<RepairTicket | null>(`${draftScope}pickupTarget`, null);
  const [editTarget, setEditTarget] = useDraftState<RepairTicket | null>(`${draftScope}editTarget`, null);
  const [partsTarget, setPartsTarget] = useDraftState<RepairTicket | null>(`${draftScope}partsTarget`, null);   // FIX-235
  const [printView, setPrintView] = useState<{ ticket: RepairTicket; mode: RepairSlipMode } | null>(null);

  const canCorrect = useCanCorrectPayments();   // FIX-251
  const [correcting, setCorrecting] = useState<RepairTicket | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['repair-tickets', statusFilter],
    queryFn: () => repairApi.list({ status: statusFilter || undefined, size: 100 }),
  });

  // จัดกลุ่มงานซ่อมเป็น "รายวัน" ตามวันรับเข้า (โซนร้าน) — list เรียงใหม่→เก่าจาก backend อยู่แล้ว
  const dayGroups = useMemo(() => {
    const groups: Array<{ key: string; tickets: RepairTicket[]; count: number; total: number }> = [];
    const byKey = new Map<string, (typeof groups)[number]>();
    for (const t of data?.content ?? []) {
      const key = shopDayKey(t.receivedAt);
      let g = byKey.get(key);
      if (!g) { g = { key, tickets: [], count: 0, total: 0 }; byKey.set(key, g); groups.push(g); }
      g.tickets.push(t);
      g.count += 1;
      g.total += t.repairCost ?? 0;
    }
    return groups;
  }, [data]);

  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Parameters<typeof repairApi.updateStatus>[1] }) =>
      repairApi.updateStatus(id, body),
    onSuccess: () => {
      toast.success('อัปเดตสถานะแล้ว');
      qc.invalidateQueries({ queryKey: ['repair-tickets'] });
      // FIX-194: เงินค่าซ่อมลงเก๊ะแล้ว → รีเฟรชยอดเก๊ะ/สรุปที่เปิดค้างอยู่
      qc.invalidateQueries({ queryKey: ['cash-session'] });
      qc.invalidateQueries({ queryKey: REPAIR_PARTS_KEY });   // FIX-235: ซ่อมเสร็จ/ยกเลิก → สต็อกอะไหล่เปลี่ยน
      qc.invalidateQueries({ queryKey: ['cash-register-summary'] });
      setDoneTarget(null);
      setPickupTarget(null);
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  const saveParts = useMutation({
    mutationFn: ({ id, parts }: { id: string; parts: RepairPartLine[] }) => repairPartsApi.setTicketParts(id, parts),
    onSuccess: () => {
      toast.success('บันทึกอะไหล่ที่ใช้แล้ว — สต็อกปรับตามแล้ว');
      qc.invalidateQueries({ queryKey: ['repair-tickets'] });
      qc.invalidateQueries({ queryKey: REPAIR_PARTS_KEY });
      setPartsTarget(null);
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  const updateDetails = useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateRepairRequest }) => repairApi.update(id, body),
    onSuccess: () => {
      toast.success('แก้ไขใบซ่อมแล้ว');
      qc.invalidateQueries({ queryKey: ['repair-tickets'] });
      setEditTarget(null);
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  // พิมพ์ใบซ่อม/ใบเสร็จ ผ่านเครื่องปริ้นความร้อน (bridge → pull-agent → browser fallback = HTML)
  const printRepair = async (t: RepairTicket, mode: RepairSlipMode) => {
    try {
      printOrchestrator.setBridgeToken(localStorage.getItem('ddmobile.bridge.token'));
      const { strategy } = await printOrchestrator.print(
        buildRepairSlip(t, mode),
        { billNo: t.ticketNo },
        { browserPrint: async () => {
          setPrintView({ ticket: t, mode });
          await new Promise((resolve) => setTimeout(resolve, 250));
          window.print();
        } },
      );
      toast.success(strategy === 'PULL_AGENT' ? 'ส่งเข้าคิวปริ้นแล้ว' : `พิมพ์แล้ว (${strategy})`);
    } catch (e) {
      toast.error(extractErrorMessage(e));
    }
  };

  const start = (t: RepairTicket) => update.mutate({ id: t.id, body: { status: 'IN_PROGRESS' } });
  // FIX-207: มีมัดจำ → ต้องเลือกว่าคืนลูกค้า (สด/โอน) หรือร้านเก็บไว้ ไม่ให้เงินค้างในระบบ
  const [cancelTarget, setCancelTarget] = useDraftState<RepairTicket | null>(`${draftScope}cancelTarget`, null);
  const cancel = (t: RepairTicket) => {
    if (t.depositAmount > 0) { setCancelTarget(t); return; }
    if (window.confirm(`ยกเลิกงานซ่อม ${t.ticketNo}?`)) {
      update.mutate({ id: t.id, body: { status: 'CANCELLED' } });
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 page-title">
          <Wrench className="h-6 w-6 text-amber-600" /> งานซ่อม / เคลม (Repair Tickets)
        </h1>
        <p className="text-sm text-slate-500">
          {isTechnician
            ? 'กด "เริ่มซ่อม" เมื่อลงมือ และ "ซ่อมเสร็จ" พร้อมค่าซ่อม — รับเครื่องคืน/รับเงินให้หน้าร้านทำ'
            : 'ติดตามงานรับซ่อมเครื่องของลูกค้า'}
        </p>
      </div>

      {/* Filter */}
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button key={f.value || 'all'}
                  onClick={() => setStatusFilter(f.value)}
                  className={`rounded-md border px-3 py-1.5 text-sm transition-colors ${
                    statusFilter === f.value
                      ? 'border-brand-500 bg-brand-50 font-semibold text-brand-700'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}>
            {f.label}
          </button>
        ))}
      </div>

      <div className="card">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-100 text-left text-xs uppercase text-slate-600">
              <tr>
                <th className="px-4 py-3">เลขใบ / ลูกค้า</th>
                <th className="px-4 py-3">เครื่อง / อาการ</th>
                <th className="px-4 py-3 text-right">{isTechnician ? 'ค่าซ่อม' : 'ค่าซ่อม / มัดจำ'}</th>
                <th className="px-4 py-3">สถานะ</th>
                <th className="px-4 py-3">รับเข้า</th>
                <th className="px-4 py-3 text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading && (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-400">กำลังโหลด...</td></tr>
              )}
              {dayGroups.map((g) => (
                <Fragment key={g.key}>
                  <tr className="bg-slate-100/70">
                    <td colSpan={6} className="px-4 py-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-700">
                          <Calendar className="inline h-3.5 w-3.5 align-[-2px]" /> {formatInShopZone(g.key, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                        </span>
                        <span className="text-slate-500">{g.count} งาน · รวมค่าซ่อม {formatTHB(g.total)}</span>
                      </div>
                    </td>
                  </tr>
                  {g.tickets.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <div className="font-mono text-xs font-semibold">{t.ticketNo}</div>
                    <div>{t.customerName}</div>
                    {t.customerPhone && <div className="text-xs text-slate-500">{t.customerPhone}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium">
                      {[t.deviceBrand, t.deviceModel, t.deviceColor].filter(Boolean).join(' ')}
                    </div>
                    {t.imei && <div className="text-xs text-slate-500 font-mono">IMEI: {t.imei}</div>}
                    {isTechnician && t.serialNumber && <div className="text-xs text-slate-500 font-mono">SN: {t.serialNumber}</div>}
                    {isTechnician && t.screenCode && <div className="text-xs font-mono text-slate-700">รหัสหน้าจอ: {t.screenCode}</div>}
                    <div className="text-xs text-slate-600"><Wrench className="inline h-4 w-4 align-[-2px]" /> {t.reportedSymptom}</div>
                    {t.outsourced && (
                      <div className="mt-0.5 inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                        ส่งช่าง{t.technicianName ? `: ${t.technicianName}` : ''}
                      </div>
                    )}
                    {(t.parts?.length ?? 0) > 0 && (
                      <div className="mt-0.5 text-[11px] text-slate-600">
                        <Cog className="inline h-3 w-3 align-[-1px]" /> อะไหล่: {t.parts!.map((p) => `${p.partName} ×${p.quantity}`).join(', ')}
                      </div>
                    )}
                    {repairWarrantyText(t) && (
                      <div className={`mt-0.5 text-[11px] ${t.warranty === 'NONE' ? 'text-slate-400' : 'text-emerald-700'}`}>
                        {repairWarrantyText(t)}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="font-semibold">{formatTHB(t.repairCost)}</div>
                    {!isTechnician && t.depositAmount > 0 && <div className="text-xs text-slate-500">มัดจำ {formatTHB(t.depositAmount)}</div>}
                    {!isTechnician && t.outsourced && (t.outsourceCost ?? 0) > 0 && (
                      <div className="text-xs text-slate-400">จ่ายช่าง {formatTHB(t.outsourceCost!)}</div>
                    )}
                    {!isTechnician && t.status === 'DONE' && <div className="text-xs text-amber-700">ค้าง {formatTHB(t.balanceDue)}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <span className={STATUS_BADGE[t.status]}>{STATUS_TH[t.status]}</span>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">{formatDateTime(t.receivedAt)}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center justify-end gap-1">
                      {t.status === 'RECEIVED' && (
                        <button className="rounded p-1.5 text-amber-700 hover:bg-amber-50" title="เริ่มซ่อม"
                                onClick={() => start(t)}><Play className="h-4 w-4" /></button>
                      )}
                      {(t.status === 'RECEIVED' || t.status === 'IN_PROGRESS') && (
                        <button className="rounded p-1.5 text-emerald-700 hover:bg-emerald-50" title="ซ่อมเสร็จ"
                                onClick={() => setDoneTarget(t)}><CheckCircle2 className="h-4 w-4" /></button>
                      )}
                      {!isTechnician && t.status === 'DONE' && (
                        <button className="rounded p-1.5 text-emerald-700 hover:bg-emerald-50" title="รับเครื่องคืน / จ่ายเงิน"
                                onClick={() => setPickupTarget(t)}><HandCoins className="h-4 w-4" /></button>
                      )}
                      {t.status !== 'PICKED_UP' && t.status !== 'CANCELLED' && (
                        <button className="rounded p-1.5 text-slate-700 hover:bg-slate-100" title="อะไหล่ที่ใช้ (ตัดสต็อก)"
                                onClick={() => setPartsTarget(t)}><Cog className="h-4 w-4" /></button>
                      )}
                      {t.status !== 'PICKED_UP' && t.status !== 'CANCELLED' && (
                        <button className="rounded p-1.5 text-blue-600 hover:bg-blue-50" title="แก้ไข/เพิ่มอาการ"
                                onClick={() => setEditTarget(t)}><Pencil className="h-4 w-4" /></button>
                      )}
                      {!isTechnician && (
                        <button className="rounded p-1.5 text-slate-600 hover:bg-slate-100" title="พิมพ์ใบรับซ่อม"
                                onClick={() => printRepair(t, 'INTAKE')}><Printer className="h-4 w-4" /></button>
                      )}
                      {!isTechnician && (t.status === 'DONE' || t.status === 'PICKED_UP') && (
                        <button className="rounded p-1.5 text-emerald-700 hover:bg-emerald-50" title="พิมพ์ใบเสร็จค่าซ่อม"
                                onClick={() => printRepair(t, 'RECEIPT')}><ReceiptText className="h-4 w-4" /></button>
                      )}
                      {canCorrect && repairItems(t).length > 0 && (
                        <button className="rounded p-1.5 text-brand-700 hover:bg-brand-50" title="แก้ยอดเงินที่รับ" aria-label={`แก้ยอดเงินที่รับ ${t.ticketNo}`}
                                onClick={() => setCorrecting(t)}><FilePen className="h-4 w-4" /></button>
                      )}
                      {!isTechnician && t.status !== 'PICKED_UP' && t.status !== 'CANCELLED' && (
                        <button className="rounded p-1.5 text-red-600 hover:bg-red-50" title="ยกเลิก"
                                onClick={() => cancel(t)}><Ban className="h-4 w-4" /></button>
                      )}
                    </div>
                  </td>
                </tr>
                  ))}
                </Fragment>
              ))}
              {data && data.content.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-400">ไม่มีงานซ่อมในสถานะนี้</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {correcting && (
        <PaymentCorrectionList title={`เงินของงานซ่อม ${correcting.ticketNo}`} onClose={() => setCorrecting(null)}
                               items={repairItems(data?.content.find((t) => t.id === correcting.id) ?? correcting)} />
      )}

      {/* ปิดงานซ่อม — กรอกค่าซ่อมจริง + งานที่ทำ */}
      {doneTarget && (
        <DoneDialog
          ticket={doneTarget}
          technician={isTechnician}
          pending={update.isPending}
          onClose={() => setDoneTarget(null)}
          onConfirm={(repairCost, workDescription, parts) =>
            update.mutate({ id: doneTarget.id, body: { status: 'DONE', repairCost, workDescription, parts } })}
        />
      )}

      {/* อะไหล่ที่ใช้ในงาน — ตัด/คืนสต็อกตามส่วนต่าง (FIX-235) */}
      {partsTarget && (
        <PartsDialog
          ticket={partsTarget}
          pending={saveParts.isPending}
          onClose={() => setPartsTarget(null)}
          onSave={(parts) => saveParts.mutate({ id: partsTarget.id, parts })}
        />
      )}

      {/* รับเครื่องคืน — เลือกวิธีชำระ */}
      {pickupTarget && (
        <PickupDialog
          ticket={pickupTarget}
          pending={update.isPending}
          onClose={() => setPickupTarget(null)}
          onConfirm={(paymentMethod) =>
            update.mutate({ id: pickupTarget.id, body: { status: 'PICKED_UP', paymentMethod } })}
        />
      )}

      {/* ยกเลิกงานที่มีมัดจำ — คืนหรือเก็บ (FIX-207) */}
      {cancelTarget && (
        <CancelDialog
          ticket={cancelTarget}
          pending={update.isPending}
          onClose={() => setCancelTarget(null)}
          onConfirm={(choice) => update.mutate(
            { id: cancelTarget.id, body: cancelRequest(choice) },
            { onSuccess: () => setCancelTarget(null) })}
        />
      )}

      {/* แก้ไข/เพิ่มอาการ ระหว่างทาง */}
      {editTarget && (
        <EditRepairDialog
          ticket={editTarget}
          technician={isTechnician}
          pending={updateDetails.isPending}
          onClose={() => setEditTarget(null)}
          onSave={(body) => updateDetails.mutate({ id: editTarget.id, body: isTechnician ? technicianEditBody(body) : body })}
        />
      )}

      {/* Hidden printout — browser fallback (bridge/pull-agent ใช้ ESC/POS) */}
      {printView && <RepairBillPrintView ticket={printView.ticket} mode={printView.mode} />}
    </div>
  );
}

// ─── Done dialog ────────────────────────────────────────────────────────────

function DoneDialog({ ticket, technician, pending, onClose, onConfirm }: {
  ticket: RepairTicket; technician: boolean; pending: boolean;
  onClose: () => void; onConfirm: (cost: number, work: string, parts: RepairPartLine[]) => void;
}) {
  const draftScope = `repairs.DoneDialog:${ticket.id}:`;   // FIX-242: ร่างอัตโนมัติ (รอด Refresh)
  useDraftLifetime(draftScope);   // ปิดหน้าต่าง = ทิ้งร่าง · Refresh = กู้คืน
  const original = linesFromTicket(ticket.parts);
  const [parts, setParts] = useDraftState<RepairPartLine[]>(`${draftScope}parts`, original);
  const [partsTotal, setPartsTotal] = useDraftState<number>(`${draftScope}partsTotal`, ticket.partsTotal ?? 0);
  const [cost, setCost] = useDraftState<number>(`${draftScope}cost`, ticket.repairCost || ticket.estimatedCost || 0);
  const [costTouched, setCostTouched] = useDraftState(`${draftScope}costTouched`, false);
  const [work, setWork] = useDraftState(`${draftScope}work`, ticket.workDescription ?? '');
  // FIX-235: ค่าซ่อมตามอะไหล่อัตโนมัติจนกว่าจะพิมพ์เอง
  const onPartsChange = (lines: RepairPartLine[], total: number) => {
    setParts(lines);
    setPartsTotal(total);
    if (!costTouched && total > 0) setCost(total);
  };
  return (
    <Dialog title={`ปิดงานซ่อม — ${ticket.ticketNo}`} onClose={onClose}>
      <label className="mb-1 block text-sm font-medium">อะไหล่ที่ใช้</label>
      <RepairPartsPicker deviceText={[ticket.deviceBrand, ticket.deviceModel].filter(Boolean).join(' ')}
                         value={parts} original={original} onChange={onPartsChange} />
      <label className="mb-1 mt-3 block text-sm font-medium">ค่าซ่อมจริง (บาท)</label>
      <input type="number" min={0} step="0.01" className="input"
             value={cost} onChange={(e) => { setCostTouched(true); setCost(Number(e.target.value) || 0); }} />
      <p className="mt-1 text-xs text-slate-500">
        {partsTotal > 0 ? <>ยอดรวมของอะไหล่ {formatTHB(partsTotal)} — ค่าซ่อมเติมให้ตามนี้ แก้ได้ (เช่น ลดให้ลูกค้า)
          {costTouched && cost !== partsTotal && <button type="button" className="ml-1 text-brand-700 underline" onClick={() => { setCost(partsTotal); setCostTouched(false); }}>ใช้ยอดอะไหล่</button>}</>
          : 'ไม่ได้ใช้อะไหล่ — ใส่ค่าซ่อม/ค่าแรงเอง'}
      </p>
      <label className="mb-1 mt-3 block text-sm font-medium">งานที่ซ่อม / อะไหล่</label>
      <textarea className="input" rows={3} placeholder="เช่น เปลี่ยนจอแท้, เปลี่ยนแบต..."
                value={work} onChange={(e) => setWork(e.target.value)} />
      {!technician && ticket.depositAmount > 0 && (
        <p className="mt-2 text-xs text-slate-500">
          มัดจำแล้ว {formatTHB(ticket.depositAmount)} · ค้างชำระ {formatTHB(Math.max(0, cost - ticket.depositAmount))}
        </p>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn-secondary" onClick={onClose}>ยกเลิก</button>
        <button className="btn-primary" disabled={pending} onClick={() => onConfirm(cost, work, parts)}>
          ยืนยันซ่อมเสร็จ
        </button>
      </div>
    </Dialog>
  );
}

// ─── อะไหล่ที่ใช้ (FIX-235) ───────────────────────────────────────────────────

function PartsDialog({ ticket, pending, onClose, onSave }: {
  ticket: RepairTicket; pending: boolean; onClose: () => void; onSave: (parts: RepairPartLine[]) => void;
}) {
  const draftScope = `repairs.PartsDialog:${ticket.id}:`;   // FIX-242: ร่างอัตโนมัติ (รอด Refresh)
  useDraftLifetime(draftScope);   // ปิดหน้าต่าง = ทิ้งร่าง · Refresh = กู้คืน
  const original = linesFromTicket(ticket.parts);
  const [parts, setParts] = useDraftState<RepairPartLine[]>(`${draftScope}parts`, original);
  const [total, setTotal] = useDraftState<number>(`${draftScope}total`, ticket.partsTotal ?? 0);
  return (
    <Dialog title={`อะไหล่ที่ใช้ — ${ticket.ticketNo}`} onClose={onClose}>
      <p className="mb-2 text-xs text-slate-500">
        เลือกอะไหล่ที่ใช้กับเครื่องนี้ — กดบันทึกแล้วสต็อกลด/คืนตามส่วนต่างทันที · ค่าซ่อมไม่เปลี่ยนเอง (ตั้งตอนกด "ซ่อมเสร็จ" หรือ "แก้ไข")
      </p>
      <RepairPartsPicker deviceText={[ticket.deviceBrand, ticket.deviceModel].filter(Boolean).join(' ')}
                         value={parts} original={original} onChange={(lines, t) => { setParts(lines); setTotal(t); }} />
      {total > 0 && ticket.repairCost > 0 && ticket.repairCost !== total && (
        <p className="mt-2 text-xs text-amber-700">ค่าซ่อมในใบงาน {formatTHB(ticket.repairCost)} ไม่เท่ากับราคาอะไหล่ {formatTHB(total)} — แก้ได้ที่ปุ่มแก้ไข</p>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn-secondary" onClick={onClose}>ยกเลิก</button>
        <button className="btn-primary" disabled={pending} onClick={() => onSave(parts)}>{pending ? 'กำลังบันทึก…' : 'บันทึกอะไหล่'}</button>
      </div>
    </Dialog>
  );
}

// ─── Pickup dialog ──────────────────────────────────────────────────────────

function PickupDialog({ ticket, pending, onClose, onConfirm }: {
  ticket: RepairTicket; pending: boolean;
  onClose: () => void; onConfirm: (method: PaymentMethod) => void;
}) {
  const draftScope = `repairs.PickupDialog:${ticket.id}:`;   // FIX-242: ร่างอัตโนมัติ (รอด Refresh)
  useDraftLifetime(draftScope);   // ปิดหน้าต่าง = ทิ้งร่าง · Refresh = กู้คืน
  const [method, setMethod] = useDraftState<PaymentMethod>(`${draftScope}method`, 'CASH');
  const settlement = repairPickupSettlement(ticket.repairCost, ticket.depositAmount);
  return (
    <Dialog title={`รับเครื่องคืน — ${ticket.ticketNo}`} onClose={onClose}>
      <div className="rounded-md bg-slate-50 p-3 text-sm">
        <div className="flex justify-between"><span>ค่าซ่อม:</span><span>{formatTHB(ticket.repairCost)}</span></div>
        <div className="flex justify-between"><span>มัดจำ:</span><span>- {formatTHB(ticket.depositAmount)}</span></div>
        {settlement.refund > 0 ? (
          <div className="flex justify-between border-t border-slate-300 pt-1 font-semibold text-rose-700">
            <span>คืนมัดจำส่วนเกินให้ลูกค้า:</span><span>{formatTHB(settlement.refund)}</span>
          </div>
        ) : (
          <div className="flex justify-between border-t border-slate-300 pt-1 font-semibold">
            <span>ต้องชำระเพิ่ม:</span><span>{formatTHB(settlement.due)}</span>
          </div>
        )}
      </div>
      <label className="mb-1 mt-3 block text-sm font-medium">{settlement.refund > 0 ? 'คืนเงินด้วยวิธี' : 'วิธีชำระเงิน'}</label>
      <div className="grid grid-cols-1 gap-2">
        {PAYMENT_OPTIONS.map((o) => (
          <button key={o.value} type="button" onClick={() => setMethod(o.value)}
                  className={`rounded-md border px-3 py-2 text-left text-sm ${
                    method === o.value
                      ? 'border-brand-500 bg-brand-50 font-semibold text-brand-700'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}>{o.label}</button>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-slate-500">
        {method === 'CASH'
          ? `เงินสด ${formatTHB(ticket.balanceDue)} จะเข้าเก๊ะกะที่เปิดอยู่ (ต้องเปิดเก๊ะก่อน)`
          : 'บันทึกเป็นยอดโอน/บัตรในเก๊ะ (ไม่กระทบเงินสด)'}
      </p>
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn-secondary" onClick={onClose}>ยกเลิก</button>
        <button className="btn-primary" disabled={pending} onClick={() => onConfirm(method)}>
          ยืนยันรับเครื่องคืน
        </button>
      </div>
    </Dialog>
  );
}

// ─── แก้ไข/เพิ่มอาการ ระหว่างทาง ──────────────────────────────────────────────
function EditRepairDialog({ ticket, technician, pending, onClose, onSave }: {
  ticket: RepairTicket; technician: boolean; pending: boolean;
  onClose: () => void; onSave: (body: UpdateRepairRequest) => void;
}) {
  const draftScope = `repairs.EditRepairDialog:${ticket.id}:`;   // FIX-242: ร่างอัตโนมัติ (รอด Refresh)
  useDraftLifetime(draftScope);   // ปิดหน้าต่าง = ทิ้งร่าง · Refresh = กู้คืน
  const [f, setF] = useDraftState(`${draftScope}f`, {
    customerName: ticket.customerName, customerPhone: ticket.customerPhone ?? '',
    deviceBrand: ticket.deviceBrand ?? '', deviceModel: ticket.deviceModel, deviceColor: ticket.deviceColor ?? '',
    imei: ticket.imei ?? '', serialNumber: ticket.serialNumber ?? '', screenCode: ticket.screenCode ?? '',
    reportedSymptom: ticket.reportedSymptom, workDescription: ticket.workDescription ?? '',
    estimatedCost: ticket.estimatedCost ?? 0, repairCost: ticket.repairCost, depositAmount: ticket.depositAmount,
    // FIX-225: STAFF ไม่เห็นค่าช่างที่บันทึกไว้ (null) → ช่องว่าง และไม่ส่งถ้าไม่ได้กรอก (backend ไม่ทับค่าเดิมอยู่แล้ว)
    outsourced: ticket.outsourced, technicianName: ticket.technicianName ?? '', outsourceCost: (ticket.outsourceCost ?? '') as number | '',
    note: ticket.note ?? '',
    warranty: (ticket.warranty ?? 'NONE') as RepairWarranty,
  });
  // FIX-207: แก้มัดจำ = มีเงินเข้า/ออกจริง → เลือกช่องทาง (ลงเก๊ะ/สมุดเงินงานซ่อม)
  const [depositMethod, setDepositMethod] = useDraftState<PaymentMethod>(`${draftScope}depositMethod`, 'CASH');
  const delta = depositDelta(ticket.depositAmount, f.depositAmount);
  // FIX-211: IMEI ที่แก้ต้องครบ 15 หลัก (ใบเก่าที่ IMEI ไม่ครบ ยังแก้ช่องอื่นได้)
  const imeiError = (f.imei ?? '') !== (ticket.imei ?? '') ? imeiProblem(f.imei) : null;
  const set = (p: Partial<typeof f>) => setF((s) => ({ ...s, ...p }));

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4">
      <div className="w-full max-w-lg rounded-lg bg-white shadow-xl">
        <div className="flex items-center justify-between border-b px-5 py-3">
          <h3 className="font-semibold">แก้ไข/เพิ่มอาการ — {ticket.ticketNo}</h3>
          <button onClick={onClose} className="rounded p-1 hover:bg-slate-100"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-3 p-5">
          <div>
            <label className="mb-1 block text-sm font-medium">อาการที่ลูกค้าแจ้ง</label>
            <textarea className="input" rows={2} value={f.reportedSymptom}
                      onChange={(e) => set({ reportedSymptom: e.target.value })} />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-amber-700"><Wrench className="inline h-4 w-4 align-[-2px]" /> อาการที่ช่างเจอเพิ่ม / งานที่ซ่อม</label>
            <textarea className="input" rows={3} placeholder="เช่น เจอบอร์ดช็อตเพิ่ม, เปลี่ยนจอ+แบต"
                      value={f.workDescription} onChange={(e) => set({ workDescription: e.target.value })} />
          </div>
          <div className={`grid gap-2 ${technician ? 'grid-cols-2' : 'grid-cols-3'}`}>
            <div>
              <label className="mb-1 block text-xs font-medium">ประเมินค่าซ่อม</label>
              <input type="number" min={0} className="input text-sm" value={f.estimatedCost}
                     onChange={(e) => set({ estimatedCost: Number(e.target.value) || 0 })} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">ค่าซ่อมจริง</label>
              <input type="number" min={0} className="input text-sm" value={f.repairCost}
                     onChange={(e) => set({ repairCost: Number(e.target.value) || 0 })} />
            </div>
            {!technician && <div>
              <label className="mb-1 block text-xs font-medium">มัดจำ</label>
              <input type="number" min={0} className="input text-sm" value={f.depositAmount}
                     onChange={(e) => set({ depositAmount: Number(e.target.value) || 0 })} />
              {delta !== 0 && (
                <div className="mt-1 space-y-1 rounded-md bg-amber-50 p-2 text-xs text-amber-800">
                  <div>{delta > 0 ? `รับมัดจำเพิ่ม ${formatTHB(delta)}` : `คืนมัดจำให้ลูกค้า ${formatTHB(-delta)}`} · ลงเก๊ะ/บัญชีเมื่อกดบันทึก</div>
                  <select className="input text-xs" value={depositMethod}
                          onChange={(e) => setDepositMethod(e.target.value as PaymentMethod)}>
                    {REPAIR_MONEY_METHODS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </div>
              )}
            </div>}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <input className="input text-sm" placeholder="ยี่ห้อ" value={f.deviceBrand} onChange={(e) => set({ deviceBrand: e.target.value })} />
            <input className="input text-sm" placeholder="รุ่น" value={f.deviceModel} onChange={(e) => set({ deviceModel: e.target.value })} />
            <input className="input text-sm" placeholder="สี" value={f.deviceColor} onChange={(e) => set({ deviceColor: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <ImeiInput className="input text-sm" placeholder="IMEI" value={f.imei ?? ''} onChange={(imei) => set({ imei })} />
            <input className="input text-sm" placeholder="รหัสหน้าจอ" value={f.screenCode} onChange={(e) => set({ screenCode: e.target.value })} />
          </div>
          <RepairWarrantyPicker value={f.warranty} onChange={(warranty) => set({ warranty })} />
          {/* ส่งซ่อมช่างนอก (FIX-093) */}
          <div className="rounded-md border border-amber-200 bg-amber-50/60 p-2.5">
            <label className="flex items-center gap-2 text-sm font-medium text-amber-900">
              <input type="checkbox" checked={f.outsourced}
                     onChange={(e) => set({ outsourced: e.target.checked })} />
              <Wrench className="inline h-4 w-4 align-[-2px]" /> ส่งซ่อมช่างอื่น
            </label>
            {f.outsourced && (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <input className="input text-sm" placeholder="ชื่อช่าง" value={f.technicianName}
                       onChange={(e) => set({ technicianName: e.target.value })} />
                {!technician && (
                  <input type="number" min={0} className="input text-sm" placeholder="ราคาส่งซ่อม (จ่ายช่าง)"
                         value={f.outsourceCost} onChange={(e) => set({ outsourceCost: e.target.value === '' ? '' : Number(e.target.value) || 0 })} />
                )}
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input className="input text-sm" placeholder="ชื่อลูกค้า" value={f.customerName} onChange={(e) => set({ customerName: e.target.value })} />
            <div><PhoneInput className="input text-sm" placeholder="เบอร์โทร 10 หลัก" value={f.customerPhone} onChange={(customerPhone) => set({ customerPhone })} /></div>
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t px-5 py-3">
          <button className="btn-secondary" onClick={onClose}>ยกเลิก</button>
          {imeiError && <span className="mr-auto self-center text-xs text-rose-600">{imeiError}</span>}
          <button className="btn-primary" disabled={pending || !!imeiError || !!phoneProblem(f.customerPhone) || !f.customerName.trim() || !f.deviceModel.trim() || !f.reportedSymptom.trim()}
                  onClick={() => onSave({
                    customerName: f.customerName, customerPhone: f.customerPhone,
                    deviceBrand: f.deviceBrand, deviceModel: f.deviceModel, deviceColor: f.deviceColor,
                    imei: f.imei, serialNumber: f.serialNumber, screenCode: f.screenCode,
                    reportedSymptom: f.reportedSymptom, workDescription: f.workDescription,
                    estimatedCost: f.estimatedCost, repairCost: f.repairCost, depositAmount: f.depositAmount,
                    depositPaymentMethod: depositMethod,
                    outsourced: f.outsourced,
                    technicianName: f.outsourced ? f.technicianName : '',
                    outsourceCost: f.outsourced ? (f.outsourceCost === '' ? undefined : f.outsourceCost) : 0,
                    note: f.note,
                    warranty: f.warranty,
                  })}>
            {pending ? 'กำลังบันทึก…' : 'บันทึก'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Generic small dialog ─────────────────────────────────────────────────────

// ─── Cancel dialog (มีมัดจำ) — FIX-207 ─────────────────────────────────────

const CANCEL_CHOICES: { value: CancelDepositChoice; label: string; hint: string }[] = [
  { value: 'REFUND_CASH', label: 'คืนมัดจำเป็นเงินสด', hint: 'เงินออกจากเก๊ะ (ต้องเปิดเก๊ะ)' },
  { value: 'REFUND_TRANSFER', label: 'คืนมัดจำผ่านโอน', hint: 'บันทึกเป็นเงินคืนผ่านบัญชีร้าน' },
  { value: 'KEEP', label: 'ร้านเก็บมัดจำไว้', hint: 'เช่น ค่าตรวจเช็ค — นับเป็นรายได้ค่าซ่อม' },
];

export function CancelDialog({ ticket, pending, onClose, onConfirm }: {
  ticket: RepairTicket; pending: boolean;
  onClose: () => void; onConfirm: (choice: CancelDepositChoice) => void;
}) {
  const draftScope = `repairs.CancelDialog:${ticket.id}:`;   // FIX-242: ร่างอัตโนมัติ (รอด Refresh)
  useDraftLifetime(draftScope);   // ปิดหน้าต่าง = ทิ้งร่าง · Refresh = กู้คืน
  const [choice, setChoice] = useDraftState<CancelDepositChoice>(`${draftScope}choice`, 'REFUND_CASH');
  return (
    <Dialog title={`ยกเลิกงานซ่อม — ${ticket.ticketNo}`} onClose={onClose}>
      <p className="text-sm text-slate-600">
        ลูกค้าจ่ายมัดจำไว้ <strong>{formatTHB(ticket.depositAmount)}</strong> — เลือกว่าจะทำอย่างไรกับเงินนี้
      </p>
      <div className="mt-3 grid gap-2">
        {CANCEL_CHOICES.map((o) => (
          <button key={o.value} type="button" onClick={() => setChoice(o.value)}
                  className={`rounded-md border px-3 py-2 text-left text-sm ${
                    choice === o.value ? 'border-brand-500 bg-brand-50 font-semibold text-brand-700'
                      : 'border-slate-200 hover:bg-slate-50'}`}>
            <div>{o.label}</div>
            <div className="text-xs font-normal text-slate-500">{o.hint}</div>
          </button>
        ))}
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn-secondary" onClick={onClose}>ไม่ยกเลิก</button>
        <button className="btn-primary bg-rose-600 hover:bg-rose-700" disabled={pending} onClick={() => onConfirm(choice)}>
          ยืนยันยกเลิกงาน
        </button>
      </div>
    </Dialog>
  );
}

function Dialog({ title, onClose, children }: {
  title: string; onClose: () => void; children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 pt-[5vh]">
      <div className="w-full max-w-lg rounded-lg bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b px-5 py-3">
          <h3 className="font-semibold">{title}</h3>
          <button onClick={onClose} className="rounded p-1 hover:bg-slate-100"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}
