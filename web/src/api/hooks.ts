import type {
  ActivityEvent,
  LoginInput,
  Me,
  MenuItem,
  MenuItemInput,
  MenuItemPatch,
  Order,
  PageMeta,
  PasswordChangeInput,
  PlaceOrderInput,
  ProfileInput,
  Quote,
  QuoteInput,
  RegisterInput,
  RestaurantDetail,
  RestaurantInput,
  RestaurantPatch,
  RestaurantSummary,
  SettingsPatch,
  Slot,
  StaffMember,
  StaffOrder,
  StaffRestaurant,
  StatusChangeInput,
} from '@pof/shared';
import { isActive } from '@pof/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { request } from './client.ts';

type Data<T> = { data: T };
type Page<T, M = PageMeta> = { data: T[]; meta: M };
const get = <T>(path: string) => request<Data<T>>(path).then((r) => r.data);

/** A mutation that refreshes the given queries once it settles, including after a conflict. */
function useChange<Input, Output>(run: (input: Input) => Promise<Output>, stale: QueryKey[]) {
  const client = useQueryClient();
  return useMutation({ mutationFn: run, onSettled: () => Promise.all(stale.map((queryKey) => client.invalidateQueries({ queryKey }))) });
}

/* ---------- Account ---------- */

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: () => get<Me | null>('/auth/me'), staleTime: 60_000 });

function useSignIn<Input>(path: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: Input) => request<Data<Me>>(path, { method: 'POST', body }).then((r) => r.data),
    onSuccess: (me) => {
      // Nothing cached for a previous person may survive.
      client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' && q.queryKey[0] !== 'kitchens' && q.queryKey[0] !== 'kitchen' });
      client.setQueryData(['me'], me);
    },
  });
}
export const useLogin = () => useSignIn<LoginInput>('/auth/login');
export const useRegister = () => useSignIn<RegisterInput>('/auth/register');
export function useLogout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => request<void>('/auth/logout', { method: 'POST' }),
    onSuccess: () => {
      client.clear();
      client.setQueryData(['me'], null);
    },
  });
}
export const useUpdateProfile = () => useChange((body: ProfileInput) => request('/auth/me', { method: 'PATCH', body }), [['me']]);
export const useChangePassword = () => useChange((body: PasswordChangeInput) => request('/auth/password', { method: 'POST', body }), []);

/* ---------- Browsing and ordering ---------- */

export const useKitchens = (q: string, cuisine: string, page: number) =>
  useQuery({
    queryKey: ['kitchens', q, cuisine, page],
    queryFn: () =>
      request<Page<RestaurantSummary, PageMeta & { cuisines: string[] }>>(`/restaurants?${new URLSearchParams({ q, cuisine, page: String(page) })}`),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
export const useKitchen = (slug: string) =>
  useQuery({ queryKey: ['kitchen', slug], queryFn: () => get<RestaurantDetail>(`/restaurants/${slug}`), enabled: slug !== '' });
export const useSlots = (slug: string, date: string) =>
  useQuery({
    queryKey: ['slots', slug, date],
    queryFn: () => get<Slot[]>(`/restaurants/${slug}/slots?date=${date}`),
    enabled: date !== '',
    refetchInterval: 60_000,
  });
export const useQuote = (input: QuoteInput) =>
  useQuery({
    queryKey: ['quote', input],
    enabled: input.lines.length > 0,
    placeholderData: keepPreviousData,
    queryFn: () => request<Data<Quote>>('/orders/quote', { method: 'POST', body: input }).then((r) => r.data),
  });
export const usePlaceOrder = () =>
  useChange(
    ({ body, key }: { body: PlaceOrderInput; key: string }) =>
      request<Data<Order>>('/orders', { method: 'POST', body, headers: { 'Idempotency-Key': key } }).then((r) => r.data),
    [['orders'], ['quote'], ['slots'], ['kitchen'], ['kitchens']],
  );
export const useMyOrders = (view: 'active' | 'past', page: number) =>
  useQuery({
    queryKey: ['orders', view, page],
    queryFn: () => request<Page<Order>>(`/orders?view=${view}&page=${page}`),
    placeholderData: keepPreviousData,
    refetchInterval: view === 'active' ? 20_000 : false,
  });
export const useOrder = (id: string) =>
  useQuery({
    queryKey: ['orders', id],
    queryFn: () => get<Order>(`/orders/${id}`),
    refetchInterval: (q) => (q.state.data && isActive(q.state.data.status) ? 10_000 : false),
  });
export const useCancelOrder = (id: string) =>
  useChange(() => request<Data<Order>>(`/orders/${id}/cancel`, { method: 'POST' }), [['orders'], ['slots'], ['kitchen']]);

/* ---------- Kitchen staff ---------- */

export const useMyKitchens = (enabled = true) =>
  useQuery({ queryKey: ['staff'], queryFn: () => get<StaffRestaurant[]>('/staff/restaurants'), enabled });
const staff = (rid: string) => `/staff/restaurants/${rid}`;
export const useKitchenOrders = (rid: string, view: 'active' | 'past', page: number) =>
  useQuery({
    queryKey: ['staff', rid, 'orders', view, page],
    queryFn: () => request<Page<StaffOrder>>(`${staff(rid)}/orders?view=${view}&page=${page}`),
    placeholderData: (previous, query) => (query?.queryKey[1] === rid && query.queryKey[3] === view ? previous : undefined),
    refetchInterval: view === 'active' ? 10_000 : false,
  });
export const useMoveOrder = (rid: string) =>
  useChange(
    ({ id, ...body }: StatusChangeInput & { id: string }) => request(`${staff(rid)}/orders/${id}/status`, { method: 'POST', body }),
    [['staff', rid, 'orders']],
  );
export const useStaffMenu = (rid: string) => useQuery({ queryKey: ['staff', rid, 'menu'], queryFn: () => get<MenuItem[]>(`${staff(rid)}/menu`) });
export const useSaveItem = (rid: string) =>
  useChange(
    ({ id, body }: { id: string | null; body: MenuItemInput | MenuItemPatch }) =>
      request(id ? `${staff(rid)}/menu/${id}` : `${staff(rid)}/menu`, { method: id ? 'PATCH' : 'POST', body }),
    [['staff', rid, 'menu'], ['kitchen']],
  );
export const useRemoveItem = (rid: string) =>
  useChange((id: string) => request(`${staff(rid)}/menu/${id}`, { method: 'DELETE' }), [['staff', rid, 'menu'], ['kitchen']]);
export const useSaveSettings = (rid: string) =>
  useChange((body: SettingsPatch) => request(staff(rid), { method: 'PATCH', body }), [['staff'], ['kitchen'], ['kitchens'], ['slots']]);

/* ---------- Administration ---------- */

export const useAdminKitchens = (page: number) =>
  useQuery({
    queryKey: ['admin', 'kitchens', page],
    queryFn: () => request<Page<StaffRestaurant>>(`/admin/restaurants?page=${page}`),
    placeholderData: keepPreviousData,
  });
export const useCreateKitchen = () =>
  useChange(
    (body: RestaurantInput) => request<Data<StaffRestaurant>>('/admin/restaurants', { method: 'POST', body }).then((r) => r.data),
    [['admin'], ['staff'], ['kitchens']],
  );
export const useUpdateKitchen = (rid: string) =>
  useChange(
    (body: RestaurantPatch) => request(`/admin/restaurants/${rid}`, { method: 'PATCH', body }),
    [['admin'], ['staff'], ['kitchens'], ['kitchen']],
  );
export const useKitchenStaff = (rid: string) =>
  useQuery({ queryKey: ['admin', 'staff', rid], queryFn: () => get<StaffMember[]>(`/admin/restaurants/${rid}/staff`) });
export const useAssignStaff = (rid: string) =>
  useChange((email: string) => request(`/admin/restaurants/${rid}/staff`, { method: 'POST', body: { email } }), [['admin']]);
export const useRemoveStaff = (rid: string) =>
  useChange((userId: string) => request(`/admin/restaurants/${rid}/staff/${userId}`, { method: 'DELETE' }), [['admin']]);
export const useActivity = (page: number) =>
  useQuery({
    queryKey: ['admin', 'activity', page],
    queryFn: () => request<Page<ActivityEvent>>(`/admin/activity?page=${page}`),
    placeholderData: keepPreviousData,
  });
