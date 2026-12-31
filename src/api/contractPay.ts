import { api } from './client';
import type { InstallmentAccount, SalesOrderResponse } from '@/types/api';

/** สัญญาในระบบสัญญา (License Contact) ที่ค้นเจอ — FIX-247 */
export interface ContractRow {
  id: string;
  number: string;
  customerName: string | null;
  phoneTail: string;
  device: string | null;
  imei: string | null;
  branchName: string | null;
  statusLabel: string;
  payable: boolean;
  /** ยอดที่ครบกำหนดแล้ว (รวมค่าปรับ) · 0 = ยังไม่ถึงกำหนด */
  owedNow: number;
}

export interface ContractLine { label: string; days: number | null; amount: number }
/** 1 งวดที่ยังค้าง รวมค่าปรับของงวดนั้นแล้ว เรียงตามลำดับที่ตัดยอด */
export interface ContractOpenLine { label: string; dueDate: string; amount: number }

export interface ContractDetail extends ContractRow {
  version: number;
  /** เหตุที่รับเงินไม่ได้ */
  reason: string | null;
  paid: number;
  total: number;
  monthly: number;
  nextDueDate: string | null;
  daysLate: number;
  /** next = ยังไม่ถึงกำหนด ยอดนี้คืองวดถัดไป */
  due: { next: boolean; dueDate: string | null; lines: ContractLine[]; total: number };
  owed: number;
  open: ContractOpenLine[];
  /** CASH_AND_TRANSFER = ใบเสร็จที่ ADMIN แก้ให้แบ่งสด/โอน (FIX-251) */
  recent: { no: number; at: string; amount: number; channel: 'CASH' | 'TRANSFER' | 'CASH_AND_TRANSFER'; billNo: string | null }[];
  waitingSlips: number;
}

export interface ContractSearchResult {
  contracts: ContractRow[];
  contractsUnavailable: boolean;
  message: string | null;
  bills: InstallmentAccount[];
}

export interface ContractPaymentBody {
  clientRequestId: string;
  contractId: string;
  version: number;
  amount: number;
  paymentMethod: 'CASH' | 'TRANSFER';
  transferredAt?: string;
  paymentReference?: string;
  tenderedAmount?: number;
  anotherTransfer: boolean;
  branchId?: string;
  cashierProfileId?: string;
}

export interface ContractPaymentView {
  clientRequestId: string;
  state: 'SENDING' | 'RECORDED' | 'BILLED' | 'REFUSED' | 'CANCELLING' | 'CANCELLED';
  message: string | null;
  code: string | null;
  canGiveUp: boolean;
  contractNumber: string;
  customerName: string | null;
  amount: number;
  paymentMethod: 'CASH' | 'TRANSFER';
  cashierName: string;
  startedAt: string;
  order: SalesOrderResponse | null;
}

const BASE = '/pos/contract-payments';

export const contractPayApi = {
  settings: () => api.get<{ enabled: boolean }>(`${BASE}/settings`).then((r) => r.data),
  search: (q: string) => api.post<ContractSearchResult>(`${BASE}/search`, { q }).then((r) => r.data),
  contract: (id: string) => api.get<ContractDetail>(`${BASE}/contracts/${id}`).then((r) => r.data),
  /** ส่งซ้ำด้วย clientRequestId เดิม = ถามผลของรายการเดิม ไม่ใช่รับเงินใหม่ */
  pay: (body: ContractPaymentBody) => api.post<ContractPaymentView>(BASE, body).then((r) => r.data),
  open: (branchId?: string) =>
    api.get<ContractPaymentView[]>(`${BASE}/open`, { params: { branchId } }).then((r) => r.data),
  giveUp: (key: string) => api.post<ContractPaymentView>(`${BASE}/${key}/give-up`).then((r) => r.data),
};
