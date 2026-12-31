import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { BatteryMedium, ClipboardCheck, Pencil, Search, Store, Wrench } from 'lucide-react';
import { inventoryApi } from '@/api/inventory';
import { PartsCheckModal } from '@/components/inventory/PartsCheckModal';
import { PartsHistoryNote } from '@/components/inventory/PartsHistoryView';
import { useDraftState } from '@/hooks/useDraftState';
import { formatDateTime, formatNumber } from '@/lib/format';
import { hasEveryPart } from '@/lib/partsHistory';
import { useBranchStore } from '@/stores/branchStore';
import type { PartsCheckFilter, PartsCheckItem, PartsCheckList } from '@/types/api';

const TABS: { value: PartsCheckFilter; label: string; count: keyof PartsCheckList['counts'] }[] = [
  { value: 'UNCHECKED', label: 'ยังไม่ได้ตรวจ', count: 'unchecked' },
  { value: 'CHECKED', label: 'ตรวจแล้ว', count: 'checked' },
  { value: 'ALL', label: 'ทั้งหมด', count: 'all' },
];

/** ขึ้นต้นด้วย inventory-serials → ทุกจุดที่แก้เครื่อง/สต็อกเปลี่ยน รายการนี้โหลดใหม่ตามเอง */
export const partsCheckKey = (check: PartsCheckFilter, page: number, q: string, branchId: string | null) =>
  ['inventory-serials', 'parts-check', { check, page, q, branchId }] as const;

/** ประวัติซ่อม / อะไหล่ (FIX-250) — iPhone มือ 2 พร้อมขายที่ต้องตรวจอะไหล่ กดบันทึกได้จากรายการเลย */
export function PartsCheckPage() {
  const draftScope = 'parts-check.page:';   // FIX-242: ร่างอัตโนมัติ (รอด Refresh)
  const branchId = useBranchStore((s) => s.activeBranchId);
  const [check, setCheck] = useDraftState<PartsCheckFilter>(`${draftScope}check`, 'UNCHECKED');
  const [searchInput, setSearchInput] = useDraftState(`${draftScope}searchInput`, '');
  const [q, setQ] = useState(searchInput.trim());
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<PartsCheckItem | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setQ(searchInput.trim()), 350);
    return () => clearTimeout(t);
  }, [searchInput]);
  useEffect(() => { setPage(0); }, [q, branchId]);

  const { data, isPending, isError, isFetching, refetch } = useQuery({
    queryKey: partsCheckKey(check, page, q, branchId),
    queryFn: () => inventoryApi.partsChecks({ check, page, size: 50, q: q || undefined, branchId: branchId || undefined }),
    placeholderData: keepPreviousData,
  });
  const list = data?.page;

  // บันทึกเครื่องสุดท้ายของหน้าสุดท้ายแล้วหน้านั้นหายไป → ถอยกลับหน้าที่ยังมีเครื่อง
  useEffect(() => {
    if (list && page > 0 && page >= list.totalPages) setPage(Math.max(0, list.totalPages - 1));
  }, [list, page]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="page-title flex items-center gap-2">
          <ClipboardCheck className="h-6 w-6 text-brand-600" /> ประวัติซ่อม / อะไหล่
        </h1>
        <p className="text-sm text-slate-500">
          iPhone มือ 2 ที่พร้อมขาย — ดูในเครื่องที่ <strong>การตั้งค่า &gt; ทั่วไป &gt; เกี่ยวกับ</strong> แล้วกดบันทึก
          ตอนทำสัญญาข้อมูลนี้จะขึ้นให้เอง
        </p>
      </div>

      <div className="card space-y-3 p-3 sm:p-4">
        <div role="group" aria-label="กรองตามการตรวจ" className="flex flex-wrap gap-2">
          {TABS.map((tab) => (
            <button key={tab.value} type="button" aria-pressed={check === tab.value}
                    onClick={() => { setCheck(tab.value); setPage(0); }}
                    className={`min-h-[2.75rem] rounded-md border px-3 text-sm font-medium ${
                      check === tab.value ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 hover:bg-slate-50'
                    }`}>
              {tab.label} <span className="font-bold">{data ? formatNumber(data.counts[tab.count]) : '…'}</span>
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input className="input min-h-[2.75rem] pl-9" aria-label="ค้นหาเครื่อง" placeholder="ค้นหา IMEI / Serial / รหัส DD / ชื่อรุ่น"
                 value={searchInput} onChange={(e) => setSearchInput(e.target.value)} />
        </div>
      </div>

      {isError && (
        <div role="alert" className="card flex items-center justify-between gap-3 p-4 text-sm text-red-700">
          โหลดรายการเครื่องไม่สำเร็จ
          <button type="button" className="btn-secondary" disabled={isFetching} onClick={() => void refetch()}>ลองใหม่</button>
        </div>
      )}
      {isPending && <div className="card p-8 text-center text-slate-500">กำลังโหลด...</div>}
      {list && list.content.length === 0 && (
        <div className="card p-8 text-center text-slate-500">{emptyText(check, q)}</div>
      )}

      {list && list.content.length > 0 && (
        <ul className="card divide-y divide-slate-100">
          {list.content.map((item) => <PartsCheckRow key={item.id} item={item} onEdit={() => setEditing(item)} />)}
        </ul>
      )}
      {list && list.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <div>หน้า {list.page + 1} / {list.totalPages} ({formatNumber(list.totalElements)} เครื่อง)</div>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>ก่อนหน้า</button>
            <button type="button" className="btn-secondary" disabled={list.last} onClick={() => setPage((p) => p + 1)}>ถัดไป</button>
          </div>
        </div>
      )}

      {editing && <PartsCheckModal key={editing.id} item={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

export function emptyText(check: PartsCheckFilter, q: string): string {
  if (q) return `ไม่พบเครื่องที่ตรงกับ "${q}" ในกลุ่มนี้`;
  if (check === 'UNCHECKED') return 'ตรวจครบทุกเครื่องแล้ว';
  return check === 'CHECKED' ? 'ยังไม่มีเครื่องที่ตรวจแล้ว' : 'ไม่มี iPhone มือ 2 ที่ต้องตรวจอะไหล่ในสต็อก';
}

function PartsCheckRow({ item, onEdit }: { item: PartsCheckItem; onEdit: () => void }) {
  const checked = hasEveryPart(item.parts);
  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="rounded bg-brand-100 px-1.5 font-mono text-xs font-semibold text-brand-700">{item.stockCode ?? 'ไม่มีรหัส'}</span>
          <span className="font-semibold text-slate-900">{item.productName ?? '-'}</span>
          <span className="text-sm text-slate-600">{[item.deviceColor, item.deviceStorage].filter(Boolean).join(' · ')}</span>
          <span className="inline-flex items-center gap-1 text-xs text-slate-600">
            <BatteryMedium className="h-4 w-4" aria-hidden /> แบต {item.batteryHealth == null ? '-' : `${item.batteryHealth}%`}
          </span>
          {item.branchName && (
            <span className="inline-flex items-center gap-1 text-xs text-slate-500"><Store className="h-3.5 w-3.5" aria-hidden /> {item.branchName}</span>
          )}
        </div>
        <dl className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs">
          <RowFact label="รุ่น" value={item.modelNumber} />
          <RowFact label="SN" value={item.serialNumber} />
          <RowFact label="IMEI" value={item.imei} />
        </dl>
        <PartsHistoryNote parts={item.parts} />
        {checked && item.parts.checkedAt && (
          <div className="text-[11px] text-slate-500">
            ตรวจเมื่อ {formatDateTime(item.parts.checkedAt)}{item.parts.checkedBy ? ` โดย ${item.parts.checkedBy}` : ''}
          </div>
        )}
      </div>
      <button type="button" onClick={onEdit} aria-label={`${checked ? 'แก้ไข' : 'บันทึก'}ประวัติซ่อม ${item.stockCode ?? item.serialNumber}`}
              className={`${checked ? 'btn-secondary' : 'btn-primary'} min-h-[2.75rem] w-full shrink-0 justify-center sm:w-auto`}>
        {checked ? <><Pencil className="h-4 w-4" /> แก้ไข</> : <><Wrench className="h-4 w-4" /> บันทึกประวัติซ่อม</>}
      </button>
    </li>
  );
}

function RowFact({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex gap-1">
      <dt className="text-slate-500">{label}</dt>
      <dd className="break-all font-mono text-slate-800">{value || '-'}</dd>
    </div>
  );
}
