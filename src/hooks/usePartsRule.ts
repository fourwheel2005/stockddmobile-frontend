import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { inventoryApi } from '@/api/inventory';
import { useStoreProfile } from '@/hooks/useStoreProfile';
import type { PhonePart } from '@/types/api';

export interface PartsRule {
  /** ชิ้นที่รุ่นนี้ต้องตรวจ — ว่าง = ไม่ต้องกรอก */
  supported: PhonePart[];
  /** ร้านเปิดสวิตช์บังคับกรอกก่อนเข้าสต็อก */
  required: boolean;
  loading: boolean;
  failed: boolean;
  retry: () => void;
}

const NONE: PhonePart[] = [];

/** FIX-248: รุ่นนี้ต้องตรวจอะไหล่ชิ้นใด และร้านบังคับไหม · enabled = ฟอร์มนี้มีเครื่องมือ 2 */
export function usePartsRule(productName: string | null | undefined, brand: string | null | undefined,
                             enabled: boolean): PartsRule {
  const typed = (productName ?? '').trim();
  const [name, setName] = useState(typed);   // หน้าลงทะเบียนพิมพ์ชื่อรุ่นเอง → รอหยุดพิมพ์ก่อนถามเซิร์ฟเวอร์
  useEffect(() => {
    const t = setTimeout(() => setName(typed), 300);
    return () => clearTimeout(t);
  }, [typed]);
  const on = enabled && name !== '';
  const maker = (brand ?? '').trim() || 'Apple';
  const support = useQuery({
    queryKey: ['parts-support', maker, name],
    queryFn: () => inventoryApi.partsSupport(name, maker),
    enabled: on,
    staleTime: Infinity,
  });
  const profile = useStoreProfile();
  return {
    supported: on && typed === name ? support.data ?? NONE : NONE,
    required: profile.data?.partsRequired ?? false,
    loading: enabled && (typed !== name || (on && support.isLoading)),
    failed: on && support.isError,
    retry: () => { void support.refetch(); },
  };
}
