import { ArrowRight, FileText, Receipt, TriangleAlert, Wallet } from 'lucide-react';
import type {
  ContractPreview, ContractRowChange, ContractSide, CorrectionChange, CorrectionWarning, DrawerEffect,
} from '@/api/corrections';
import { bahtText, signedBahtText } from '@/lib/corrections/money';
import { contractStatusText, varianceText } from '@/lib/corrections/labels';
import { formatDate } from '@/lib/format';
import { Group, Notice } from './fields';

/** เดิม → ใหม่ ในบรรทัดเดียว · โปรแกรมอ่านหน้าจออ่านว่า "จาก … เป็น …" */
export function FromTo({ from, to }: { from: string | null; to: string | null }) {
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-x-1.5 tabular-nums">
      <span className="text-slate-500"><span className="sr-only">จาก </span>{from ?? 'ไม่มี'}</span>
      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
      <strong className="text-slate-900"><span className="sr-only"> เป็น </span>{to ?? 'ไม่มี'}</strong>
    </span>
  );
}

export function ChangeRow({ label, from, to }: { label: string; from: string | null; to: string | null }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
      <span className="text-slate-600">{label}</span>
      <FromTo from={from} to={to} />
    </div>
  );
}

const Plain = ({ label, value }: { label: string; value: string }) => (
  <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
    <span className="text-slate-600">{label}</span><span className="tabular-nums text-slate-800">{value}</span>
  </div>
);

export function Warnings({ warnings }: { warnings: CorrectionWarning[] }) {
  if (warnings.length === 0) return null;
  return (
    <Notice role="alert" tone="bad" icon={TriangleAlert}>
      <div className="font-semibold">ดูก่อนยืนยัน</div>
      <ul className="mt-1 list-disc space-y-1 pl-4">
        {warnings.map((w) => <li key={w.message}>{w.message}</li>)}
      </ul>
    </Notice>
  );
}

export function DocumentBlock({ title, changes }: { title: string; changes: CorrectionChange[] }) {
  return (
    <Group title={title} icon={Receipt}>
      {changes.length === 0
        ? <p className="text-sm text-slate-500">ตัวเลขไม่เปลี่ยน</p>
        : <div className="space-y-1.5">{changes.map((c) => <ChangeRow key={c.label} {...c} />)}</div>}
    </Group>
  );
}

export function DrawerBlock({ drawer }: { drawer: DrawerEffect | null }) {
  return (
    <Group title="เก๊ะ" icon={Wallet}>
      {!drawer ? <p className="text-sm text-slate-500">รายการนี้ไม่ได้อยู่ในกะไหน เงินในเก๊ะไม่เปลี่ยน</p> : (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-slate-600">กะ {drawer.sessionNo}</span>
            <span className={`badge ${drawer.closed ? 'bg-slate-200 text-slate-700' : 'bg-emerald-100 text-emerald-800'}`}>
              {drawer.closed ? 'ปิดแล้ว' : 'เปิดอยู่'}
            </span>
          </div>
          {drawer.cashDelta === 0
            ? <p className="text-sm text-slate-700">เงินสดในเก๊ะไม่เปลี่ยน</p>
            : <Plain label="เงินสดในเก๊ะเปลี่ยน" value={`${signedBahtText(drawer.cashDelta)} บาท`} />}
          {drawer.expectedBefore != null && drawer.expectedAfter != null && drawer.cashDelta !== 0 && (
            <ChangeRow label="เงินสดที่ควรมี" from={bahtText(drawer.expectedBefore)} to={bahtText(drawer.expectedAfter)} />
          )}
          {drawer.closed && (
            <>
              {(drawer.varianceBefore != null || drawer.varianceAfter != null) && (
                <ChangeRow label="ขาด/เกิน" from={varianceText(drawer.varianceBefore)} to={varianceText(drawer.varianceAfter)} />
              )}
              <p className="text-xs text-slate-500">ยอดที่นับจริงไม่เปลี่ยน · ไม่กระทบเงินของกะวันนี้</p>
            </>
          )}
        </div>
      )}
    </Group>
  );
}

const same = (a: number | null, b: number | null) => (a ?? 0) === (b ?? 0);

function RowChange({ row }: { row: ContractRowChange }) {
  const added = row.amountFrom == null;
  const removed = row.amountTo == null;
  return (
    <li className="space-y-0.5 py-2 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-x-2 text-sm">
        <span className="font-medium text-slate-800">{row.label}</span>
        <span className="text-xs text-slate-500">
          {added ? 'เพิ่มงวด' : removed ? 'ตัดงวดนี้ออก' : ''}
          {row.dueDate ? `${added || removed ? ' · ' : ''}ครบกำหนด ${formatDate(row.dueDate)}` : ''}
        </span>
      </div>
      {!same(row.amountFrom, row.amountTo) && (
        <ChangeRow label="ยอดงวด" from={added ? null : bahtText(row.amountFrom)} to={removed ? null : bahtText(row.amountTo)} />
      )}
      {!same(row.paidFrom, row.paidTo) && <ChangeRow label="จ่ายแล้ว" from={bahtText(row.paidFrom ?? 0)} to={bahtText(row.paidTo ?? 0)} />}
      {!same(row.feeFrom, row.feeTo) && <ChangeRow label="ค่าปรับ" from={bahtText(row.feeFrom ?? 0)} to={bahtText(row.feeTo ?? 0)} />}
    </li>
  );
}

function SideView({ side, heading }: { side: ContractSide; heading?: string }) {
  const { before: b, after: a } = side;
  const money: [string, number, number][] = [
    ['เงินดาวน์', b.downPayment, a.downPayment],
    ['ราคารวมในสัญญา', b.salePrice, a.salePrice],
    ['ยอดต่องวด', b.installmentAmount, a.installmentAmount],
    ['จ่ายแล้ว', b.paid, a.paid],
  ];
  return (
    <div className="space-y-2">
      <div className="text-sm">
        {heading && <span className="mr-1 font-medium text-slate-500">{heading}</span>}
        <span className="font-semibold text-slate-900">{side.number}</span>
        {side.customerName && <span className="text-slate-600"> · {side.customerName}</span>}
      </div>
      <div className="space-y-1.5">
        {b.status !== a.status && <ChangeRow label="สถานะ" from={contractStatusText(b.status)} to={contractStatusText(a.status)} />}
        {money.filter(([, from, to]) => from !== to).map(([label, from, to]) => (
          <ChangeRow key={label} label={label} from={bahtText(from)} to={bahtText(to)} />
        ))}
        {b.installmentsCount !== a.installmentsCount && (
          <ChangeRow label="จำนวนงวด" from={`${b.installmentsCount} งวด`} to={`${a.installmentsCount} งวด`} />
        )}
        {b.owed === a.owed
          ? <Plain label="ยอดคงเหลือ" value={`${bahtText(a.owed)} (เท่าเดิม)`} />
          : <ChangeRow label="ยอดคงเหลือ" from={bahtText(b.owed)} to={bahtText(a.owed)} />}
        {b.lateFee === a.lateFee
          ? a.lateFee !== 0 && <Plain label="ค่าปรับค้างจ่าย" value={`${bahtText(a.lateFee)} (เท่าเดิม)`} />
          : <ChangeRow label="ค่าปรับค้างจ่าย" from={bahtText(b.lateFee)} to={bahtText(a.lateFee)} />}
        {b.lateRows !== a.lateRows && <ChangeRow label="งวดที่ค้าง" from={`${b.lateRows} งวด`} to={`${a.lateRows} งวด`} />}
        {b.lateDays !== a.lateDays && <ChangeRow label="ค้างนานสุด" from={`${b.lateDays} วัน`} to={`${a.lateDays} วัน`} />}
      </div>
      {side.receipts.length > 0 && (
        <ul className="space-y-1.5">
          {side.receipts.map((r) => (
            <li key={r.no}>
              <ChangeRow label={r.amountTo == null ? `ใบเสร็จที่ ${r.no} ย้ายออก` : r.amountFrom == null ? `ใบเสร็จที่ ${r.no} ย้ายเข้า` : `ใบเสร็จที่ ${r.no}`}
                         from={r.amountFrom == null ? null : bahtText(r.amountFrom)} to={r.amountTo == null ? null : bahtText(r.amountTo)} />
            </li>
          ))}
        </ul>
      )}
      {side.rows.length > 0 && (
        <div>
          <div className="mb-1 text-xs font-semibold text-slate-500">งวดที่เปลี่ยน {side.rows.length} งวด</div>
          <ul className="divide-y divide-slate-100 rounded-md bg-slate-50 px-3 py-2">
            {side.rows.map((row) => <RowChange key={row.seq} row={row} />)}
          </ul>
        </div>
      )}
    </div>
  );
}

/** `stays` = เหตุที่สัญญาไม่เปลี่ยน เมื่อ backend ไม่ได้ส่งผลของสัญญามา */
export function ContractBlock({ preview, stays }: { preview: ContractPreview | null; stays: string }) {
  return (
    <Group title="สัญญา" icon={FileText}>
      {!preview ? <p className="text-sm text-slate-600">{stays}</p> : (
        <>
          {!preview.changesContract && (
            <p className="text-sm text-emerald-800">ยอดในสัญญาตรงกับบิลหลังแก้อยู่แล้ว ไม่แก้สัญญาซ้ำ</p>
          )}
          <SideView side={preview.contract} heading={preview.to ? 'ย้ายออกจาก' : undefined} />
          {preview.to && <div className="border-t border-slate-200 pt-3"><SideView side={preview.to} heading="ย้ายไป" /></div>}
        </>
      )}
    </Group>
  );
}
