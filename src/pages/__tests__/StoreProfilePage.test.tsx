import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { navItems } from '@/components/AppShell';
import { StoreProfilePage } from '@/pages/StoreProfilePage';

describe('StoreProfilePage navigation', () => {
  it('is a back-office category for admin and manager only', () => {
    const item = navItems.find((nav) => nav.to === '/store-profile');
    expect(item?.label).toBe('ข้อมูลร้าน');
    expect(item?.roles).toEqual(['ADMIN', 'MANAGER']);
  });

  it('shows the parts-history switch as the shop has it (FIX-248)', () => {
    const page = (partsRequired?: boolean) => {
      const qc = new QueryClient();
      qc.setQueryData(['store-profile'], { version: 1, shopName: 'ร้าน', partsRequired });
      return renderToStaticMarkup(<QueryClientProvider client={qc}><StoreProfilePage /></QueryClientProvider>);
    };
    expect(page(true)).toMatch(/<input[^>]*type="checkbox"[^>]*checked=""/);
    expect(page(false)).toMatch(/<input[^>]*type="checkbox"(?![^>]*checked="")[^>]*>/);
    expect(page(undefined)).not.toContain('type="checkbox"');   // เซิร์ฟเวอร์รุ่นเก่ายังไม่มีสวิตช์
  });
});
