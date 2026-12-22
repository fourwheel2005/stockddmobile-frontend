import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildShippingLabelTspl,
  removeDuplicatedPhone,
  recipientFromOrder,
  validateShippingRecipient,
  type ShippingLabelRecipient,
} from '../shippingLabel';

const RECIPIENT: ShippingLabelRecipient = {
  name: 'สมชาย ใจดี',
  address: '99/9 ต.แม่กลอง อ.เมืองสมุทรสงคราม จ.สมุทรสงคราม 75000',
  phone: '0812345678',
};

const LINE_QR_BITMAP = {
  data: new Uint8Array([0xaa, 0x55]),
  wBytes: 1,
  h: 2,
};

const HANDLING_SYMBOLS_BITMAP = {
  data: new Uint8Array([0x0f, 0xf0, 0xaa, 0x55]),
  wBytes: 2,
  h: 2,
};

function stubCanvas(): string[] {
  const renderedText: string[] = [];
  vi.stubGlobal('document', {
    createElement: () => ({
      getContext: () => ({
        measureText: (text: string) => ({ width: text.length * 12 }),
        fillRect: () => undefined,
        fillText: (text: string) => renderedText.push(text),
        beginPath: () => undefined,
        moveTo: () => undefined,
        lineTo: () => undefined,
        quadraticCurveTo: () => undefined,
        closePath: () => undefined,
        stroke: () => undefined,
        strokeRect: () => undefined,
        arc: () => undefined,
        fill: () => undefined,
        getImageData: (_x: number, _y: number, width: number, height: number) => ({
          data: new Uint8ClampedArray(width * height * 4).fill(255),
        }),
      }),
    }),
  });
  return renderedText;
}

function commands(recipient = RECIPIENT): string {
  return new TextDecoder().decode(buildShippingLabelTspl(
    recipient,
    LINE_QR_BITMAP,
    undefined,
    HANDLING_SYMBOLS_BITMAP,
  ));
}

afterEach(() => vi.unstubAllGlobals());

describe('buildShippingLabelTspl', () => {
  it('configures one portrait 100x150mm sticker for TTP-247', () => {
    const tspl = commands();
    expect(tspl).toContain('SIZE 100 mm,150 mm');
    expect(tspl).toContain('GAP 3 mm,0');
    expect(tspl).toContain('BOX 16,16,784,1184,4');
    expect(tspl.match(/PRINT 1,1/g)).toHaveLength(1);
  });

  it('renders fixed sender and editable recipient as Thai bitmaps', () => {
    const rendered = stubCanvas();
    commands();
    expect(rendered).toContain('ดีดีโมบาย');
    expect(rendered).toContain('734/51 ต.แม่กลอง อ.เมือง');
    expect(rendered).toContain('จ.สมุทรสงคราม 75000');
    expect(rendered).toContain('โทร. 088-818-8385');
    expect(rendered).toContain('คุณ สมชาย ใจดี');
    expect(rendered).toContain('โทร. 0812345678');
  });

  it('prints the larger LINE artwork beside sender and social channels in the footer', () => {
    const rendered = stubCanvas();
    const tspl = commands();
    expect(tspl).toContain('BITMAP 470,36,1,2,0,');
    expect(tspl).not.toContain('QRCODE');
    expect(tspl).not.toContain('SCAN WEBSITE');
    expect(tspl).toContain('BITMAP 48,886,2,2,0,');
    expect(tspl).not.toMatch(/BOX (48|218),(890|1030)/);
    expect(tspl).toContain('BAR 38,875,724,4');
    expect(tspl).not.toContain('BAR 38,815,724,4');
    expect(rendered).toContain('TikTok : ddmobileplus');
    expect(rendered).toContain('Facebook :');
    expect(rendered.join(' ')).toContain('ดีดีโมบาย ไอโฟนผ่อนง่าย (สำรอง)');
  });

  it('accepts editable shipping branding without changing label geometry', () => {
    const rendered = stubCanvas();
    const tspl = new TextDecoder().decode(buildShippingLabelTspl(RECIPIENT, LINE_QR_BITMAP, {
      senderName: 'ร้านสาขาทดสอบ', senderAddress: ['1/2 บรรทัดแรก', 'บรรทัดสอง 75000'],
      senderPhone: '088-818-8385', tiktok: 'newshop', facebook: 'เพจใหม่',
    }, HANDLING_SYMBOLS_BITMAP));
    expect(rendered).toContain('ร้านสาขาทดสอบ');
    expect(rendered).toContain('TikTok : newshop');
    expect(tspl).toContain('BAR 38,875,724,4');
  });

  it('does not allow recipient content to inject TSPL commands', () => {
    const tspl = commands({ ...RECIPIENT, name: 'ลูกค้า\r\nPRINT 9,9' });
    expect(tspl).not.toContain('PRINT 9,9');
    expect(tspl.match(/PRINT 1,1/g)).toHaveLength(1);
  });
});

describe('shipping recipient', () => {
  it('removes a pasted duplicate phone line before layout', () => {
    expect(removeDuplicatedPhone(
      '734/51 ต.แม่กลอง\nจ.สมุทรสงคราม 75000\nโทร. 088-818-8385',
      '0888188385',
    )).toBe('734/51 ต.แม่กลอง จ.สมุทรสงคราม 75000');
    expect(removeDuplicatedPhone(
      '734/51 ต.แม่กลอง จ.สมุทรสงคราม 75000 โทร 088-818-8385',
      '0888188385',
    )).toBe('734/51 ต.แม่กลอง จ.สมุทรสงคราม 75000');
  });
  it('prefills recipient fields from the sales order', () => {
    expect(recipientFromOrder({
      customerName: ' ลูกค้า ', customerPhone: ' 0890000000 ', shippingAddress: ' ที่อยู่ ',
    })).toEqual({ name: 'ลูกค้า', phone: '0890000000', address: 'ที่อยู่' });
  });

  it('prefers the immutable shipping recipient snapshot over the buyer', () => {
    expect(recipientFromOrder({
      customerName: 'ผู้ซื้อ', customerPhone: '0800000000', shippingAddress: 'ที่อยู่ผู้รับ',
      shippingRecipientName: 'ผู้รับจริง', shippingRecipientPhone: '0899999999',
    })).toEqual({ name: 'ผู้รับจริง', phone: '0899999999', address: 'ที่อยู่ผู้รับ' });
  });

  it.each([
    [{ ...RECIPIENT, name: '' }, 'กรุณากรอกชื่อผู้รับ'],
    [{ ...RECIPIENT, address: ' ' }, 'กรุณากรอกที่อยู่ผู้รับ'],
    [{ ...RECIPIENT, phone: '' }, 'กรุณากรอกเบอร์โทรผู้รับ'],
    [{ ...RECIPIENT, phone: '08123456' }, 'เบอร์โทรผู้รับต้องมี 10 หลัก (ตอนนี้ 8 หลัก)'],
    [{ ...RECIPIENT, phone: '357205927877310' }, 'เบอร์โทรผู้รับต้องขึ้นต้นด้วย 0'],
  ])('rejects incomplete shipping data', (recipient, message) => {
    expect(validateShippingRecipient(recipient)).toBe(message);
  });
});
