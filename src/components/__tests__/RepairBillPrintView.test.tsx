import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PaymentMethod, RepairTicket } from '@/types/api';
import { RepairBillPrintView } from '../RepairBillPrintView';

const ticket = (paymentMethod: PaymentMethod) => ({
  ticketNo: 'REP-1', receivedAt: '2027-01-01T03:00:00', receivedBy: 'a', customerName: 'ลูกค้าทดสอบ', deviceModel: 'เครื่องทดสอบ',
  reportedSymptom: 'จอแตก', depositAmount: 0, repairCost: 1000, balanceDue: 1000, paymentMethod,
}) as unknown as RepairTicket;

describe('RepairBillPrintView', () => {
  it('says how the repair was paid in Thai, also when a correction split it (FIX-251)', () => {
    for (const [method, label] of [['CASH', 'เงินสด'], ['TRANSFER', 'โอน'], ['MIXED', 'ผสม']] as const) {
      const html = renderToStaticMarkup(<RepairBillPrintView mode="RECEIPT" ticket={ticket(method)} />);
      expect(html).toContain(`<span>วิธีชำระ:</span><span>${label}</span>`);
    }
  });
});
