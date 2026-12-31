import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { vi } from 'vitest';
import { api } from '@/api/client';
import { useAuthStore } from '@/stores/authStore';
import type { User } from '@/types/api';
import { apiError } from './correctionFixtures';

/** เซิร์ฟเวอร์จำลองของเทสต์คอมโพเนนต์ — ตอบตาม "METHOD /path" และจำทุกคำขอไว้ตรวจ (ใช้คู่กับ miniDom) */

export interface FakeCall { method: string; url: string; body: Record<string, unknown>; headers: Record<string, string> }
type Reply = unknown | ((call: FakeCall) => unknown);

export function fakeApi(routes: Record<string, Reply>) {
  const calls: FakeCall[] = [];
  const answer = async (method: string, url: string, body: unknown, config?: { headers?: Record<string, string> }) => {
    const call: FakeCall = { method, url, body: (body ?? {}) as Record<string, unknown>, headers: config?.headers ?? {} };
    calls.push(call);
    const key = `${method} ${url}`;
    if (!(key in routes)) throw apiError(404, `ไม่มีคำตอบจำลองของ ${key}`);
    const reply = routes[key];
    return { data: typeof reply === 'function' ? await reply(call) : reply };
  };
  vi.spyOn(api, 'get').mockImplementation(((url: string, config?: never) => answer('GET', url, undefined, config)) as never);
  for (const method of ['post', 'put', 'patch'] as const) {
    vi.spyOn(api, method).mockImplementation(
      ((url: string, body: unknown, config?: never) => answer(method.toUpperCase(), url, body, config)) as never);
  }
  return { calls, routes, sent: (key: string) => calls.filter((c) => `${c.method} ${c.url}` === key) };
}

export const loginAs = (role: User['role']) => useAuthStore.setState({ user: { id: 'u1', username: 'tester', role } as unknown as User });

export const testClient = () => new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: 10_000 } } });

/** ที่อยู่ปัจจุบันของหน้า — ไว้ตรวจว่าลิงก์ถูกล้างหลังปิดหน้าต่าง */
export function WhereAmI() {
  const { pathname, search } = useLocation();
  return <output data-testid="url">{pathname}{search}</output>;
}

export function Providers({ client = testClient(), path = '/', children }: { client?: QueryClient; path?: string; children: ReactNode }) {
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>{children}</MemoryRouter>
    </QueryClientProvider>
  );
}
