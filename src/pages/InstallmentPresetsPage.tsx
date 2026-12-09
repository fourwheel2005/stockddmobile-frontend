import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { CreditCard, Plus, Save, Trash2, Info, History, RefreshCw } from 'lucide-react';
import {
  installmentPresetsApi, type InstallmentPresetResponse,
} from '@/api/installmentPresets';
import { productsApi } from '@/api/products';
import { extractErrorMessage } from '@/api/client';
import { formatTHB } from '@/lib/format';
import { buildTermTable, monthColumns, parseTermTable, type TermTable } from '@/lib/installmentTable';
import { AddMonthColumn, TermCellInput } from '@/components/products/InstallmentTermCells';
import { PriceHistoryModal } from '@/components/products/PriceHistoryModal';
import { RunningPromoBadge, promotionsFor, useRunningPromotions } from '@/components/promotions/RunningPromoBadge';
import { useDraftState } from '@/hooks/useDraftState';

/**
 * ตารางดาวน์/ผ่อน "มือ 2" ต่อ รุ่น×ความจุ (FIX-123) — แก้ที่นี่ที่เดียว
 * เครื่องมือ 2 ที่ "รับเข้าใหม่" และรุ่น+ความจุตรง จะได้ดาวน์/ค่างวดจากตารางนี้อัตโนมัติ
 * (พนักงานกรอกผ่อนรายเครื่องเองตอนรับเข้า = ค่าที่กรอกชนะ)
 * FIX-213: บันทึกแล้วเครื่องมือ 2 ที่ยังไม่ขายเปลี่ยนตาม เฉพาะช่องที่แก้และเครื่องยังใช้ราคาตาราง
 */



interface RowDraft {
  cash: string;
  down: string;
  monthly: TermTable;
  dirty: boolean;
}

export function InstallmentPresetsPage() {
  const draftScope = 'installmentPresets.page:';   // FIX-242: ร่างอัตโนมัติ (รอด Refresh)
  const qc = useQueryClient();
  const runningPromos = useRunningPromotions();   // FIX-217 ป้ายโปร
  const { data: presets = [], isLoading } = useQuery({
    queryKey: ['installment-presets'],
    queryFn: installmentPresetsApi.list,
  });
  const { data: productPage } = useQuery({
    queryKey: ['products', 'all'],
    queryFn: () => productsApi.list({ page: 0, size: 500 }),
    staleTime: 60_000,
  });
  const phoneProducts = useMemo(
    () => (productPage?.content ?? []).filter((p) => p.serialized && p.active !== false),
    [productPage]);

  // draft ต่อแถว (แก้แล้วค่อยกดบันทึกทีละแถว — ชัดว่าแถวไหนยังไม่ได้เซฟ)
  const [drafts, setDrafts] = useDraftState<Record<string, RowDraft>>(`${draftScope}drafts`, {});
  const draftOf = (p: InstallmentPresetResponse): RowDraft =>
    drafts[p.id] ?? { cash: p.cashPrice != null ? String(p.cashPrice) : '', down: String(p.downPayment), monthly: parseTermTable(p.installmentTerms), dirty: false };
  const patchDraft = (p: InstallmentPresetResponse, patch: Partial<RowDraft>) =>
    setDrafts((d) => ({ ...d, [p.id]: { ...draftOf(p), ...patch, dirty: true } }));

  const upsert = useMutation({
    mutationFn: installmentPresetsApi.upsert,
    onSuccess: (row) => {
      const synced = row.syncedDevices ?? 0;
      toast.success(`บันทึก ${row.productName} ${row.storage}GB แล้ว`
        + (synced > 0 ? ` — เครื่องมือ 2 ในสต็อกเปลี่ยนตาม ${synced} เครื่อง (เว็บ/POS อัปเดต)` : ' — ไม่มีเครื่องในสต็อกที่ต้องเปลี่ยน'));
      setDrafts((d) => { const n = { ...d }; delete n[row.id]; return n; });
      qc.invalidateQueries({ queryKey: ['installment-presets'] });
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });
  // FIX-213: เครื่องที่ถือราคาตารางชุดเก่า (ตารางถูกแก้ก่อนมีการส่งต่อ) → ให้ตามทันทั้งตาราง
  const syncDevices = useMutation({
    mutationFn: installmentPresetsApi.syncDevices,
    onSuccess: (res) => toast.success(res.updated > 0
      ? `อัปเดตเครื่องมือ 2 ในสต็อกให้ตรงตาราง ${res.updated} เครื่อง (เว็บ/POS อัปเดต)`
      : 'เครื่องมือ 2 ในสต็อกตรงกับตารางอยู่แล้ว'),
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  const del = useMutation({
    mutationFn: (id: string) => installmentPresetsApi.delete(id),
    onSuccess: () => {
      toast.success('ลบแถวแล้ว');
      qc.invalidateQueries({ queryKey: ['installment-presets'] });
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  const saveRow = (p: InstallmentPresetResponse) => {
    const d = draftOf(p);
    if (d.down.trim() === '' || Number(d.down) < 0) { toast.error('กรอกเงินดาวน์ให้ถูกต้อง'); return; }
    const terms = buildTermTable(d.monthly);
    if (terms === '[]') { toast.error('กรอกค่างวดอย่างน้อย 1 ช่อง'); return; }
    if (d.cash.trim() !== '' && Number(d.cash) <= 0) { toast.error('ราคาซื้อสดต้องมากกว่า 0'); return; }
    upsert.mutate({
      productId: p.productId, storage: p.storage,
      downPayment: Number(d.down), installmentTerms: terms,
      cashPrice: d.cash.trim() === '' ? null : Number(d.cash),
    });
  };

  // ─── เพิ่มแถวใหม่ ───
  const [newProductId, setNewProductId] = useDraftState(`${draftScope}newProductId`, '');
  const [newStorage, setNewStorage] = useDraftState(`${draftScope}newStorage`, '');
  const [newDown, setNewDown] = useDraftState(`${draftScope}newDown`, '');
  const [newCash, setNewCash] = useDraftState(`${draftScope}newCash`, '');
  const [newMonthly, setNewMonthly] = useDraftState<TermTable>(`${draftScope}newMonthly`, {});
  const [history, setHistory] = useState<InstallmentPresetResponse | null>(null);
  // คอลัมน์เดือนที่ผู้ใช้เพิ่มเอง (FIX-200) — รวมกับค่าเริ่มต้นและเดือนที่มีในข้อมูล
  const [extraMonths, setExtraMonths] = useDraftState<number[]>(`${draftScope}extraMonths`, []);
  const MONTH_COLS = monthColumns([...presets.map((p) => draftOf(p).monthly), newMonthly], extraMonths);
  const addRow = () => {
    if (!newProductId) { toast.error('เลือกรุ่นก่อน'); return; }
    if (!newStorage.trim()) { toast.error('กรอกความจุ เช่น 128'); return; }
    if (newDown.trim() === '' || Number(newDown) < 0) { toast.error('กรอกเงินดาวน์'); return; }
    const terms = buildTermTable(newMonthly);
    if (terms === '[]') { toast.error('กรอกค่างวดอย่างน้อย 1 ช่อง'); return; }
    if (newCash.trim() !== '' && Number(newCash) <= 0) { toast.error('ราคาซื้อสดต้องมากกว่า 0'); return; }
    upsert.mutate(
      { productId: newProductId, storage: newStorage, downPayment: Number(newDown), installmentTerms: terms,
        cashPrice: newCash.trim() === '' ? null : Number(newCash) },
      { onSuccess: () => { setNewProductId(''); setNewStorage(''); setNewDown(''); setNewCash(''); setNewMonthly({}); } },
    );
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="page-title flex items-center gap-2">
          <CreditCard className="h-6 w-6 text-brand-600" /> ตารางผ่อนมือ 2
        </h1>
        <p className="text-sm text-slate-500">
          ดาวน์/ค่างวดมาตรฐานต่อ รุ่น×ความจุ — เครื่องมือ 2 ที่<strong>รับเข้าใหม่</strong>และรุ่นตรง
          จะได้ราคาชุดนี้อัตโนมัติ · กรอกเองตอนรับเข้า = ค่าที่กรอกชนะ ·
          บันทึกแล้ว<strong>เครื่องมือ 2 ที่ยังไม่ขาย</strong>เปลี่ยนตามเฉพาะช่องที่แก้ (เครื่องที่ตั้งราคาเองช่องนั้นไม่ถูกแตะ · เครื่องที่ขายแล้วไม่แตะ)
        </p>
        <button type="button" className="btn-secondary mt-2" disabled={syncDevices.isPending}
                title="ให้เครื่องมือ 2 ที่ยังไม่ขาย ซึ่งยังถือราคาตารางชุดเก่า เปลี่ยนตามตารางปัจจุบันทุกแถว"
                onClick={() => { if (confirm('อัปเดตเครื่องมือ 2 ที่ยังไม่ขายให้ตรงกับตารางปัจจุบันทุกแถว?\n(เปลี่ยนเฉพาะเครื่องที่ยังใช้ราคาตารางชุดเก่า · เครื่องที่ตั้งราคาเองไม่ถูกแตะ)')) syncDevices.mutate(); }}>
          <RefreshCw className={`h-4 w-4 ${syncDevices.isPending ? 'animate-spin' : ''}`} />
          {syncDevices.isPending ? 'กำลังอัปเดต...' : 'อัปเดตเครื่องในสต็อกให้ตรงตาราง'}
        </button>
      </div>

      {/* เพิ่มแถวใหม่ */}
      <div className="card">
        <div className="card-body flex flex-wrap items-end gap-2">
          <div className="min-w-52 flex-1">
            <label className="mb-0.5 block text-xs font-semibold text-slate-600">รุ่น</label>
            <select className="input" value={newProductId} onChange={(e) => setNewProductId(e.target.value)}>
              <option value="">— เลือกรุ่น —</option>
              {phoneProducts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="w-24">
            <label className="mb-0.5 block text-xs font-semibold text-slate-600">ความจุ</label>
            <input className="input" placeholder="128" value={newStorage}
                   onChange={(e) => setNewStorage(e.target.value)} />
          </div>
          <div className="w-28">
            <label className="mb-0.5 block text-xs font-semibold text-slate-600">ราคาซื้อสด (บาท)</label>
            <input type="number" min={0} className="input" placeholder="เว้น=ไม่ตั้ง" value={newCash}
                   title="ราคาขายเงินสดมาตรฐานของมือ 2 รุ่นนี้ — เติมให้เครื่องที่รับเข้าใหม่และยังไม่ตั้งราคาขาย"
                   onChange={(e) => setNewCash(e.target.value)} />
          </div>
          <div className="w-28">
            <label className="mb-0.5 block text-xs font-semibold text-slate-600">ดาวน์หลัก (บาท)</label>
            <input type="number" min={0} className="input" placeholder="1490" value={newDown}
                   onChange={(e) => setNewDown(e.target.value)} />
          </div>
          {MONTH_COLS.map((m) => (
            <div key={m} className="w-24">
              <label className="mb-0.5 block text-xs font-semibold text-slate-600">{m} เดือน</label>
              <TermCellInput cell={newMonthly[m]} rowDown={newDown}
                             onChange={(cell) => setNewMonthly((v) => ({ ...v, [m]: cell }))} />
            </div>
          ))}
          <AddMonthColumn existing={MONTH_COLS} onAdd={(m) => setExtraMonths((v) => [...v, m])} />
          <button type="button" onClick={addRow} disabled={upsert.isPending}
                  className="btn-primary bg-emerald-600 hover:bg-emerald-700">
            <Plus className="h-4 w-4" /> เพิ่ม/ทับราคา
          </button>
        </div>
      </div>

      {/* ตาราง */}
      <div className="card">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-2.5">รุ่น</th>
                <th className="px-5 py-2.5">ความจุ</th>
                <th className="px-5 py-2.5 text-right">ราคาซื้อสด</th>
                <th className="px-5 py-2.5 text-right">ดาวน์หลัก<div className="text-[10px] font-normal normal-case text-slate-400">ใช้เมื่องวดไม่ระบุ</div></th>
                {MONTH_COLS.map((m) => <th key={m} className="px-3 py-2.5 text-right">{m} เดือน<div className="text-[10px] font-normal normal-case text-slate-400">ค่างวด / ดาวน์</div></th>)}
                <th className="px-5 py-2.5 text-right"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading && (
                <tr><td colSpan={MONTH_COLS.length + 5} className="px-5 py-8 text-center text-slate-400">กำลังโหลด...</td></tr>
              )}
              {presets.map((p) => {
                const d = draftOf(p);
                return (
                  <tr key={p.id} className={d.dirty ? 'bg-amber-50/60' : 'hover:bg-slate-50'}>
                    <td className="px-5 py-2 font-medium">
                      {p.productName}
                      <RunningPromoBadge promos={promotionsFor(runningPromos, 'SECOND_HAND', p.productId, p.storage)} />
                    </td>
                    <td className="px-5 py-2">{p.storage}GB</td>
                    <td className="px-3 py-2 text-right">
                      <input type="number" min={0} className="input w-28 text-right text-sm" placeholder="—"
                             title="ราคาซื้อสดมาตรฐานของมือ 2 รุ่นนี้ — เติมให้เครื่องรับเข้าใหม่ที่ยังไม่ตั้งราคาขาย"
                             value={d.cash} onChange={(e) => patchDraft(p, { cash: e.target.value })} />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <input type="number" min={0} className="input w-28 text-right text-sm"
                             value={d.down} onChange={(e) => patchDraft(p, { down: e.target.value })} />
                    </td>
                    {MONTH_COLS.map((m) => (
                      <td key={m} className="px-2 py-2 text-right">
                        <TermCellInput compact cell={d.monthly[m]} rowDown={d.down}
                                       onChange={(cell) => patchDraft(p, { monthly: { ...d.monthly, [m]: cell } })} />
                      </td>
                    ))}
                    <td className="px-5 py-2 text-right">
                      <div className="flex items-center justify-end gap-1">
                        {d.dirty && (
                          <button type="button" onClick={() => saveRow(p)} disabled={upsert.isPending}
                                  className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-xs font-semibold text-white hover:bg-emerald-700">
                            <Save className="h-3.5 w-3.5" /> บันทึก
                          </button>
                        )}
                        <button type="button" onClick={() => setHistory(p)} title="ดูประวัติราคาย้อนหลัง"
                                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100">
                          <History className="h-4 w-4" />
                        </button>
                        <button type="button"
                                onClick={() => { if (confirm(`ลบราคา ${p.productName} ${p.storage}GB ?`)) del.mutate(p.id); }}
                                className="rounded-md p-1.5 text-red-600 hover:bg-red-50">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!isLoading && presets.length === 0 && (
                <tr><td colSpan={MONTH_COLS.length + 5} className="px-5 py-10 text-center text-slate-400">
                  ยังไม่มีราคาในตาราง — เพิ่มแถวแรกด้านบน
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
        {presets.length > 0 && (
          <div className="border-t border-slate-100 px-5 py-2 text-xs text-slate-500">
            <Info className="inline h-3.5 w-3.5 align-[-2px]" /> ตัวอย่าง: {presets[0].productName} {presets[0].storage}GB ดาวน์ {formatTHB(presets[0].downPayment)} ·
            แก้ตัวเลขในแถว → แถวเป็นสีเหลือง → กดบันทึก · ช่องล่างของแต่ละเดือน = ดาวน์เฉพาะงวดนั้น (เว้น = ใช้ดาวน์หลัก) · ปุ่ม "เพิ่มเดือน" ยืดงวดได้ เช่น 24/36
          </div>
        )}
      </div>
      {history && (
        <PriceHistoryModal productId={history.productId} productName={history.productName}
                           storage={history.storage} condition="SECOND_HAND" onClose={() => setHistory(null)} />
      )}
    </div>
  );
}
