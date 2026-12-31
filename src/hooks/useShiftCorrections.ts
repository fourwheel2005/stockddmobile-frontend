import { useQuery } from '@tanstack/react-query';
import { correctionsApi } from '@/api/corrections';
import { extractErrorMessage } from '@/api/client';
import { shiftEntries } from '@/lib/corrections/shift';
import { useMoneyControl } from './useMoneyControl';

/**
 * บิลที่ถูกแก้ของกะ (FIX-251, C3–C5)
 * `show` = มีหัวข้อนี้ไหม: เปิดสวิตช์อยู่ หรือมีการแก้จริง — ปิดสวิตช์และไม่เคยแก้ หน้าจอเหมือนเดิม
 */
export function useShiftCorrections(sessionId: string) {
  const control = useMoneyControl();
  const on = control.billCorrection || control.otherCorrection;
  const query = useQuery({
    queryKey: ['shift-corrections', sessionId], queryFn: () => correctionsApi.ofShift(sessionId),
    // กำลังแก้อยู่ = ปิดเก๊ะไม่ได้ จึงถามถี่จนรู้ผล · ปกติตามรอบเดียวกับยอดในเก๊ะ
    refetchInterval: ({ state }) => {
      const list = state.data ? shiftEntries(state.data) : null;
      if (list?.sending) return 5_000;
      return on || (list && list.total > 0) ? 30_000 : false;
    },
  });
  const list = query.data ? shiftEntries(query.data) : null;
  return {
    show: on || (list?.total ?? 0) > 0,
    list, loading: query.isLoading, problem: query.isError && !list ? extractErrorMessage(query.error) : null,
    retry: () => void query.refetch(),
  };
}
