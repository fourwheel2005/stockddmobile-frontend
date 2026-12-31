import { useQuery } from '@tanstack/react-query';
import { moneyControlApi, type MoneyControl } from '@/api/moneyControl';

export const MONEY_CONTROL_KEY = ['money-control'] as const;

const ALL_OFF: MoneyControl = {
  billCorrection: false, otherCorrection: false, planLock: false,
  planLockExempt: null, planLockedForMe: false, version: 0,
};

/**
 * สวิตช์แก้ยอดเงิน (FIX-251) — ยังไม่รู้ / backend รุ่นเก่าไม่มี endpoint = ถือว่าปิดทุกตัว หน้าจอจึงเหมือนเดิม
 * ของจริงตรวจซ้ำที่ backend ทุกครั้ง · `ready` = รู้ค่าจริงของร้านแล้ว
 */
export function useMoneyControl(): MoneyControl & { ready: boolean } {
  const { data } = useQuery({ queryKey: MONEY_CONTROL_KEY, queryFn: moneyControlApi.get, staleTime: 60_000 });
  return { ...(data ?? ALL_OFF), ready: data !== undefined };
}
