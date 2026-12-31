import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Save, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { extractErrorMessage } from '@/api/client';
import { inventoryApi } from '@/api/inventory';
import { PartsHistoryFields } from '@/components/inventory/PartsHistoryFields';
import { useModalChrome } from '@/hooks/useModalChrome';
import { partsFormFrom, partsProblem, partsRequest } from '@/lib/partsHistory';
import type { PartsCheckItem } from '@/types/api';

/** บันทึก/แก้ไขประวัติอะไหล่ของเครื่องเดียว (FIX-250) — ช่องอื่นของเครื่องไม่ถูกแตะ */
export function PartsCheckModal({ item, onClose }: { item: PartsCheckItem; onClose: () => void }) {
  useModalChrome(onClose);
  const qc = useQueryClient();
  const { supported } = item.parts;
  const [parts, setParts] = useState(() => partsFormFrom(item.parts));
  const problem = partsProblem(parts, supported, true);

  const save = useMutation({
    mutationFn: () => inventoryApi.updateParts(item.id, item.version, partsRequest(parts, supported) ?? { items: [] }),
    onSuccess: () => {
      toast.success(`บันทึกประวัติซ่อมแล้ว — ${item.stockCode ?? item.productName ?? item.serialNumber}`);
      onClose();
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
    // ไม่ผ่านก็โหลดใหม่ด้วย: เครื่องอาจถูกแก้หรือขายไปแล้วจากอีกจอ
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['inventory-serials'] });
      void qc.invalidateQueries({ queryKey: ['serials'] });
    },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); if (!problem && !save.isPending) save.mutate(); };

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/50 p-2 sm:p-4">
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-label="บันทึกประวัติซ่อม / อะไหล่"
            className="w-full max-w-2xl rounded-lg bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h3 className="font-semibold">บันทึกประวัติซ่อม / อะไหล่</h3>
            <p className="break-words text-xs text-slate-500">
              {[item.productName, item.deviceColor, item.deviceStorage, item.stockCode].filter(Boolean).join(' · ')}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="ปิด" className="rounded p-2 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </div>
        <div className="space-y-3 p-4 sm:p-5">
          <div>
            <p className="mb-1 text-xs text-slate-500">ดูให้ตรงกับเครื่องในมือก่อนบันทึก</p>
            <dl className="grid grid-cols-1 gap-2 rounded-lg bg-slate-50 p-3 text-sm sm:grid-cols-3">
              <Fact label="Serial (SN)" value={item.serialNumber} />
              <Fact label="IMEI" value={item.imei} />
              <Fact label="หมายเลขรุ่น (Model)" value={item.modelNumber} />
            </dl>
          </div>
          <PartsHistoryFields value={parts} onChange={setParts} saved={item.parts} requiredText="ต้องเลือกครบทุกชิ้น"
                              rule={{ supported, required: true, loading: false, failed: false, retry: () => undefined }} />
          {problem && <p role="status" className="text-sm text-slate-600">{problem}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t px-4 py-3 sm:px-5">
          <button type="button" className="btn-secondary min-h-[2.75rem]" onClick={onClose}>ยกเลิก</button>
          <button type="submit" className="btn-primary min-h-[2.75rem]" disabled={!!problem || save.isPending}>
            <Save className="h-4 w-4" /> {save.isPending ? 'กำลังบันทึก...' : 'บันทึก'}
          </button>
        </div>
      </form>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="break-all font-mono font-semibold text-slate-800">{value || '-'}</dd>
    </div>
  );
}
