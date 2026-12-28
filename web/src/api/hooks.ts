import type {
  Account,
  ActivityEvent,
  AdminOverview,
  AdminRestaurantPatch,
  Booking,
  CreateBookingInput,
  Email,
  JoinInput,
  LoginInput,
  ManagedRestaurant,
  ManageRestaurantPatch,
  Me,
  MenuItem,
  MenuItemInput,
  MenuItemPatch,
  Message,
  PageMeta,
  PasswordChangeInput,
  Person,
  ProfileInput,
  Quote,
  QuoteInput,
  RegisterInput,
  RestaurantBooking,
  RestaurantDetail,
  RestaurantStatus,
  RestaurantSummary,
  ReviewInput,
  Slot,
  StatusChangeInput,
} from '@pof/shared';
import { isActive } from '@pof/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { request } from './client.ts';

type Data<T> = { data: T };
type Page<T, M = PageMeta> = { data: T[]; meta: M };
type View = 'active' | 'past';
const get = <T>(path: string) => request<Data<T>>(path).then((r) => r.data);
const send = <T>(path: string, method: 'POST' | 'PATCH' | 'DELETE', body?: unknown, headers?: Record<string, string>) =>
  request<Data<T> | undefined>(path, { method, body, headers }).then((r) => r?.data as T);

/** Screens refresh when useLive hears of a change; this slow timer covers anything it missed. */
const FALLBACK = 120_000;

/** A mutation that refreshes the given queries once it settles, including after a conflict. */
function useChange<Input, Output>(run: (input: Input) => Promise<Output>, stale: QueryKey[]) {
  const client = useQueryClient();
  return useMutation({ mutationFn: run, onSettled: () => Promise.all(stale.map((queryKey) => client.invalidateQueries({ queryKey }))) });
}

/* ---------- Account ---------- */

const PUBLIC = ['me', 'restaurants', 'restaurant', 'slots', 'quote'];
export const useMe = () => useQuery({ queryKey: ['me'], queryFn: () => get<Me | null>('/auth/me'), staleTime: 60_000 });

/** Nothing private cached for a previous person may survive. */
const forgetPrivate = (client: QueryClient) => client.removeQueries({ predicate: (q) => !PUBLIC.includes(String(q.queryKey[0])) });

function useSignIn<Input>(path: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: Input) => send<Me>(path, 'POST', body),
    onSuccess: (me) => {
      forgetPrivate(client);
      client.setQueryData(['me'], me);
    },
  });
}
export const useLogin = () => useSignIn<LoginInput>('/auth/login');
export const useRegister = () => useSignIn<RegisterInput>('/auth/register');
export const useJoin = () => useSignIn<JoinInput>('/auth/join');
export function useLogout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => send<void>('/auth/logout', 'POST'),
    onSuccess: async () => {
      // An answer still on its way must not sign the person back in on screen.
      await client.cancelQueries();
      // Not client.clear(): that forgets who is watching, so the menu would go on showing the signed-in links.
      client.setQueryData(['me'], null);
      forgetPrivate(client);
    },
  });
}
export const useUpdateProfile = () => useChange((body: ProfileInput) => send('/auth/me', 'PATCH', body), [['me']]);
export const useChangePassword = () => useChange((body: PasswordChangeInput) => send('/auth/password', 'POST', body), []);

/* ---------- Browsing and booking ---------- */

export const useRestaurants = (q: string, cuisine: string, page: number) =>
  useQuery({
    queryKey: ['restaurants', q, cuisine, page],
    queryFn: () =>
      request<Page<RestaurantSummary, PageMeta & { cuisines: string[] }>>(`/restaurants?${new URLSearchParams({ q, cuisine, page: String(page) })}`),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
export const useRestaurant = (slug: string) =>
  useQuery({ queryKey: ['restaurant', slug], queryFn: () => get<RestaurantDetail>(`/restaurants/${slug}`), enabled: slug !== '' });
/** What the list already knows, so a restaurant's page has its photo and name from the first frame. */
export const knownSummary = (client: QueryClient, slug: string) =>
  client
    .getQueriesData<Page<RestaurantSummary>>({ queryKey: ['restaurants'] })
    .flatMap(([, page]) => page?.data ?? [])
    .find((r) => r.slug === slug);

export const useSlots = (slug: string, date: string, party: number) =>
  useQuery({
    queryKey: ['slots', slug, date, party],
    queryFn: () => get<Slot[]>(`/restaurants/${slug}/slots?date=${date}&party=${party}`),
    enabled: date !== '',
    placeholderData: (previous, query) => (query?.queryKey[2] === date ? previous : undefined),
    refetchInterval: 60_000,
  });
export const useQuote = (input: QuoteInput) =>
  useQuery({
    queryKey: ['quote', input],
    enabled: input.lines.length > 0,
    placeholderData: keepPreviousData,
    queryFn: () => send<Quote>('/bookings/quote', 'POST', input),
  });
export const useBook = () =>
  useChange(
    ({ body, key }: { body: CreateBookingInput; key: string }) => send<Booking>('/bookings', 'POST', body, { 'Idempotency-Key': key }),
    [['bookings'], ['quote'], ['slots'], ['restaurant'], ['restaurants']],
  );
export const useMyBookings = (view: View, page: number, enabled = true) =>
  useQuery({
    queryKey: ['bookings', view, page],
    queryFn: () => request<Page<Booking>>(`/bookings?view=${view}&page=${page}`),
    placeholderData: keepPreviousData,
    refetchInterval: view === 'active' ? FALLBACK : false,
    enabled,
  });
export const useBooking = (id: string) =>
  useQuery({
    queryKey: ['bookings', id],
    queryFn: () => get<Booking>(`/bookings/${id}`),
    refetchInterval: (q) => (q.state.data && isActive(q.state.data.status) ? FALLBACK : false),
  });
export const useCancelBooking = (id: string) =>
  useChange(() => send<Booking>(`/bookings/${id}/cancel`, 'POST'), [['bookings'], ['slots'], ['restaurant']]);
export const useAskNewTime = (id: string) =>
  useChange((arrivalAt: string) => send<Booking>(`/bookings/${id}/time`, 'POST', { arrivalAt }), [['bookings'], ['slots']]);

/* ---------- Conversation: the same for both sides, at different addresses ---------- */

const chatPath = (bookingId: string, rid?: string) => (rid ? `/manage/${rid}/bookings/${bookingId}` : `/bookings/${bookingId}`);
const chatKey = (bookingId: string, rid?: string) => (rid ? ['manage', rid, 'bookings', bookingId, 'messages'] : ['bookings', bookingId, 'messages']);
export const useMessages = (bookingId: string, rid?: string) =>
  useQuery({
    queryKey: chatKey(bookingId, rid),
    queryFn: () => get<Message[]>(`${chatPath(bookingId, rid)}/messages`),
    refetchInterval: FALLBACK,
  });
export const useSendMessage = (bookingId: string, rid?: string) =>
  useChange((text: string) => send<Message>(`${chatPath(bookingId, rid)}/messages`, 'POST', { text }), [chatKey(bookingId, rid)]);
export const useMarkRead = (bookingId: string, rid?: string) =>
  useChange(() => send<void>(`${chatPath(bookingId, rid)}/read`, 'POST'), [rid ? ['manage', rid, 'bookings'] : ['bookings']]);

/* ---------- Running a restaurant ---------- */

const EVERYWHERE: QueryKey[] = [['manage'], ['admin'], ['restaurant'], ['restaurants'], ['slots']];
const manage = (rid: string) => `/manage/${rid}`;

export const useMyRestaurants = () => useQuery({ queryKey: ['manage'], queryFn: () => get<ManagedRestaurant[]>('/manage') });
export const useRestaurantBookings = (rid: string, view: View, page: number) =>
  useQuery({
    queryKey: ['manage', rid, 'bookings', view, page],
    queryFn: () => request<Page<RestaurantBooking>>(`${manage(rid)}/bookings?view=${view}&page=${page}`),
    placeholderData: (previous, query) => (query?.queryKey[1] === rid && query.queryKey[3] === view ? previous : undefined),
    refetchInterval: view === 'active' ? FALLBACK : false,
  });
export const useMoveBooking = (rid: string) =>
  useChange(
    ({ id, ...body }: StatusChangeInput & { id: string }) => send(`${manage(rid)}/bookings/${id}/status`, 'POST', body),
    [['manage', rid, 'bookings'], ['admin'], ['slots']],
  );
export const useAnswerTime = (rid: string) =>
  useChange(
    ({ id, accept }: { id: string; accept: boolean }) => send(`${manage(rid)}/bookings/${id}/time`, 'POST', { accept }),
    [['manage', rid, 'bookings'], ['slots']],
  );
export const useBroadcast = (rid: string) =>
  useChange((text: string) => send<{ sent: number }>(`${manage(rid)}/broadcast`, 'POST', { text }), [['manage', rid, 'bookings']]);
export const useMenu = (rid: string) => useQuery({ queryKey: ['manage', rid, 'menu'], queryFn: () => get<MenuItem[]>(`${manage(rid)}/menu`) });
export const useSaveItem = (rid: string) =>
  useChange(
    ({ id, body }: { id: string | null; body: MenuItemInput | MenuItemPatch }) =>
      send(id ? `${manage(rid)}/menu/${id}` : `${manage(rid)}/menu`, id ? 'PATCH' : 'POST', body),
    [['manage', rid, 'menu'], ['restaurant']],
  );
export const useRemoveItem = (rid: string) =>
  useChange((id: string) => send(`${manage(rid)}/menu/${id}`, 'DELETE'), [['manage', rid, 'menu'], ['restaurant']]);
export const useSaveRestaurant = (rid: string) => useChange((body: ManageRestaurantPatch) => send(manage(rid), 'PATCH', body), EVERYWHERE);
export const useResubmit = (rid: string) => useChange(() => send(`${manage(rid)}/resubmit`, 'POST'), EVERYWHERE);
export const useUploadPhoto = (rid: string) => useChange((photo: Blob) => send<{ photo: string }>(`${manage(rid)}/photos`, 'POST', photo), []);

/* ---------- Administration ---------- */

export type AdminRestaurant = ManagedRestaurant & { people: Person[] };
const useAdminPage = <T, M = PageMeta>(name: string, page: number, query = '') =>
  useQuery({
    queryKey: ['admin', name, query, page],
    queryFn: () => request<Page<T, M>>(`/admin/${name}?page=${page}${query}`),
    placeholderData: keepPreviousData,
    refetchInterval: FALLBACK,
  });
export const useOverview = () =>
  useQuery({ queryKey: ['admin', 'overview'], queryFn: () => get<AdminOverview>('/admin/overview'), refetchInterval: FALLBACK });
export const useAdminRestaurants = (status: RestaurantStatus | '', page: number) =>
  useAdminPage<AdminRestaurant>('restaurants', page, status && `&status=${status}`);
export const useAllBookings = (view: View, page: number) => useAdminPage<RestaurantBooking>('bookings', page, `&view=${view}`);
export const useAccounts = (page: number) => useAdminPage<Account>('accounts', page);
export const useEmails = (page: number) => useAdminPage<Email, PageMeta & { delivering: boolean }>('emails', page);
export const useActivity = (page: number) => useAdminPage<ActivityEvent>('activity', page);

export const useAdminUpdate = (rid: string) =>
  useChange((body: AdminRestaurantPatch) => send(`/admin/restaurants/${rid}`, 'PATCH', body), EVERYWHERE);
export const useReview = (rid: string) => useChange((body: ReviewInput) => send(`/admin/restaurants/${rid}/review`, 'POST', body), EVERYWHERE);
export const useAddPerson = (rid: string) => useChange((email: string) => send(`/admin/restaurants/${rid}/people`, 'POST', { email }), [['admin']]);
export const useRemovePerson = (rid: string) =>
  useChange((userId: string) => send(`/admin/restaurants/${rid}/people/${userId}`, 'DELETE'), [['admin']]);
export const useBlock = () =>
  useChange(({ id, blocked }: { id: string; blocked: boolean }) => send(`/admin/accounts/${id}`, 'PATCH', { blocked }), [['admin']]);
export const useResend = () => useChange((id: string) => send(`/admin/emails/${id}/resend`, 'POST'), [['admin', 'emails']]);
