import { type FormEvent } from 'react';
import { useDraftState } from '@/hooks/useDraftState';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Building2, FileText, PackageCheck, Save, Wrench } from 'lucide-react';
import toast from 'react-hot-toast';
import { extractErrorMessage } from '@/api/client';
import { storeProfileApi } from '@/api/storeProfile';
import { MoneyControlCard } from '@/components/corrections/MoneyControlCard';
import { PhoneInput } from '@/components/PhoneInput';
import { phoneProblem } from '@/lib/phone';
import { STORE_PROFILE_QUERY_KEY, useStoreProfile } from '@/hooks/useStoreProfile';
import type { StoreProfile, UpdateStoreProfileRequest } from '@/types/api';

type EditableKey = keyof UpdateStoreProfileRequest;
type Draft = UpdateStoreProfileRequest;

interface TextFieldProps {
  label: string;
  field: EditableKey;
  draft: Draft;
  onChange: (field: EditableKey, value: string) => void;
  multiline?: boolean;
  phone?: boolean;
}

function TextField({ label, field, draft, onChange, multiline, phone }: TextFieldProps) {
  const value = String(draft[field] ?? '');
  if (phone) {
    // FIX-245: เบอร์ร้าน 10 หลัก ขึ้นต้น 0 · เก็บขีดไว้โชว์บนใบเสร็จ
    return (
      <label className="block text-sm font-medium text-slate-700">
        {label}
        <PhoneInput keepFormat required className="input mt-1" placeholder="เช่น 088-818-8385"
                    value={value} onChange={(v) => onChange(field, v)} />
      </label>
    );
  }
  const common = {
    className: 'input mt-1', value,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      onChange(field, event.target.value),
  };
  return (
    <label className="block text-sm font-medium text-slate-700">
      {label}
      {multiline
        ? <textarea {...common} className="input mt-1 min-h-20 resize-y" />
        : <input {...common} />}
    </label>
  );
}

function Section({ title, hint, icon: Icon, children }: {
  title: string; hint: string; icon: typeof Building2; children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-start gap-3">
        <div className="rounded-lg bg-brand-50 p-2 text-brand-700"><Icon className="h-5 w-5" /></div>
        <div><h2 className="font-semibold text-slate-900">{title}</h2><p className="text-xs text-slate-500">{hint}</p></div>
      </div>
      <div className="grid gap-4 md:grid-cols-2">{children}</div>
    </section>
  );
}

function editable(profile: StoreProfile): Draft {
  const { updatedBy: _updatedBy, updatedAt: _updatedAt, ...draft } = profile;
  return draft;
}

export function StoreProfilePage() {
  const query = useStoreProfile();
  const queryClient = useQueryClient();
  // FIX-242: เก็บเฉพาะช่องที่พนักงานแก้ (ร่าง รอด Refresh) แล้ววางทับข้อมูลจากระบบ
  // — เดิม setDraft ทุกครั้งที่ข้อมูลร้านโหลดใหม่ (กลับมาที่แท็บ/อีกเครื่องบันทึก) → สิ่งที่พิมพ์ค้างถูกทับหาย
  const [edits, setEdits, clearEdits] = useDraftState<Partial<Draft>>('store.profile:edits', {});
  const draft: Draft | null = query.data ? { ...editable(query.data), ...edits } : null;
  const mutation = useMutation({
    mutationFn: storeProfileApi.update,
    onSuccess: (saved) => {
      queryClient.setQueryData(STORE_PROFILE_QUERY_KEY, saved);
      clearEdits();
      toast.success('บันทึกข้อมูลร้านแล้ว');
    },
    onError: (error) => toast.error(extractErrorMessage(error)),
  });
  if (query.isError) return <div className="p-8 text-red-600">โหลดข้อมูลร้านไม่สำเร็จ</div>;
  if (query.isLoading || !draft) return <div className="p-8 text-slate-500">กำลังโหลดข้อมูลร้าน...</div>;
  const update = (field: EditableKey, value: string) =>
    setEdits((current) => ({ ...current, [field]: value }));
  const submit = (event: FormEvent) => { event.preventDefault(); mutation.mutate(draft); };
  return (
    <>
    <form className="mx-auto max-w-6xl space-y-5 p-5 md:p-8" onSubmit={submit}>
      <header><h1 className="text-2xl font-bold text-slate-900">ข้อมูลร้าน</h1>
        <p className="text-sm text-slate-500">แยกข้อมูลตามเอกสาร เพื่อป้องกันการแก้เบอร์หน้าร้านกระทบใบกำกับภาษี</p></header>
      <Section title="หน้าร้านและใบเสร็จธรรมดา" hint="ใช้บนหัวใบเสร็จรับเงินทั่วไป" icon={Building2}>
        <TextField label="ชื่อร้าน" field="shopName" draft={draft} onChange={update} />
        <TextField label="เบอร์โทรบนใบเสร็จ" field="receiptPhone" draft={draft} onChange={update} phone />
        <TextField label="ที่อยู่บนใบเสร็จ" field="receiptAddress" draft={draft} onChange={update} multiline />
        <TextField label="เว็บไซต์" field="website" draft={draft} onChange={update} />
      </Section>
      <Section title="ข้อมูลนิติบุคคลและภาษี" hint="ใช้กับใบกำกับภาษี ใบลดหนี้ และรายงานบัญชี" icon={FileText}>
        <TextField label="ชื่อบริษัท" field="legalName" draft={draft} onChange={update} />
        <TextField label="สาขา" field="branchLabel" draft={draft} onChange={update} />
        <TextField label="เลขประจำตัวผู้เสียภาษี 13 หลัก" field="taxId" draft={draft} onChange={update} />
        <TextField label="เบอร์โทรบริษัท" field="taxPhone" draft={draft} onChange={update} phone />
        <div className="md:col-span-2"><TextField label="ที่อยู่จดทะเบียน" field="taxAddress" draft={draft} onChange={update} multiline /></div>
      </Section>
      <Section title="ใบจัดส่งและช่องทางร้าน" hint="ใช้กับป้ายความร้อน 100 × 150 มม." icon={PackageCheck}>
        <TextField label="ชื่อผู้ส่ง" field="shippingSenderName" draft={draft} onChange={update} />
        <TextField label="เบอร์ผู้ส่ง" field="shippingPhone" draft={draft} onChange={update} phone />
        <TextField label="ที่อยู่ผู้ส่ง บรรทัด 1" field="shippingAddressLine1" draft={draft} onChange={update} />
        <TextField label="ที่อยู่ผู้ส่ง บรรทัด 2" field="shippingAddressLine2" draft={draft} onChange={update} />
        <TextField label="TikTok" field="tiktok" draft={draft} onChange={update} />
        <TextField label="Facebook" field="facebook" draft={draft} onChange={update} />
      </Section>
      {draft.partsRequired !== undefined && (
        <Section title="รับ iPhone มือ 2 เข้าสต็อก" hint="ประวัติอะไหล่และการซ่อม ดูในเครื่องที่ การตั้งค่า > ทั่วไป > เกี่ยวกับ" icon={Wrench}>
          <label className="flex items-start gap-2 text-sm text-slate-700 md:col-span-2">
            <input type="checkbox" className="mt-1" checked={draft.partsRequired}
                   onChange={(e) => { const partsRequired = e.target.checked; setEdits((current) => ({ ...current, partsRequired })); }} />
            <span>
              <span className="font-medium">บังคับกรอกประวัติอะไหล่ก่อนเข้าสต็อก</span>
              <span className="block text-xs text-slate-500">เปิดแล้ว iPhone มือ 2 ที่ยังกรอกไม่ครบจะเข้าสต็อกไม่ได้ทุกทาง · เครื่องที่อยู่ในสต็อกแล้วไม่ถูกกระทบ</span>
            </span>
          </label>
        </Section>
      )}
      <div className="sticky bottom-4 flex justify-end">
        <button className="btn-primary shadow-lg" type="submit"
                disabled={mutation.isPending
                  || (['receiptPhone', 'taxPhone', 'shippingPhone'] as const).some((k) => phoneProblem(String(draft[k] ?? ''), true) !== null)}>
          <Save className="h-4 w-4" />{mutation.isPending ? 'กำลังบันทึก...' : 'บันทึกข้อมูลร้าน'}
        </button>
      </div>
    </form>
    <MoneyControlCard />
    </>
  );
}
