import { useCallback, useEffect, useState } from 'react';

import type { PaymentStatus } from '@/lib/delivery';
import { HISTORY_PAGE_SIZE, HISTORY_STATUSES, hasMorePages, type HistoryRole } from '@/lib/history';
import type { OrderStatus } from '@/lib/orders';
import { getMyRiderRating, type RiderRatingSummary } from '@/lib/ratingsApi';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export type HistoryItem = {
  id: string;
  status: OrderStatus;
  payment_status: PaymentStatus;
  price_kobo: number;
  pickup_address: string;
  dropoff_address: string;
  created_at: string;
  /** Customer history only: the stars they gave, if they rated this order. */
  my_score: number | null;
};

const COLUMNS = 'id, status, payment_status, price_kobo, pickup_address, dropoff_address, created_at';
const LOAD_ERROR = 'We could not load your history. Check your connection and try again.';

/**
 * Ended orders (customer) or jobs (rider), newest first, a page at a time.
 * RLS returns only the user's own orders; the filter picks which side they were on.
 */
export function useHistory(role: HistoryRole) {
  const { session } = useSession();
  const userId = session?.user.id ?? null;
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchPage = useCallback(
    async (before: string | null): Promise<HistoryItem[] | null> => {
      if (!userId) return [];
      let query = supabase
        .from('orders')
        .select(COLUMNS)
        .eq(role === 'rider' ? 'rider_id' : 'customer_id', userId)
        .in('status', HISTORY_STATUSES)
        .order('created_at', { ascending: false })
        .limit(HISTORY_PAGE_SIZE);
      if (before) query = query.lt('created_at', before);
      const { data, error: queryError } = await query;
      if (queryError) return null;
      const rows = data ?? [];

      // Customers see the stars they gave. Riders never read single ratings (RLS).
      const scores = new Map<string, number>();
      if (role === 'customer' && rows.length > 0) {
        const { data: ratings } = await supabase
          .from('ratings')
          .select('order_id, score')
          .in(
            'order_id',
            rows.map((r) => r.id),
          );
        for (const r of ratings ?? []) scores.set(r.order_id, r.score);
      }
      return rows.map((r) => ({ ...r, my_score: scores.get(r.id) ?? null }));
    },
    [role, userId],
  );

  const reload = useCallback(async () => {
    const page = await fetchPage(null);
    if (page === null) {
      setError(LOAD_ERROR);
    } else {
      setError(null);
      setItems(page);
      setHasMore(hasMorePages(page.length));
    }
    setLoaded(true);
  }, [fetchPage]);

  const loadMore = useCallback(async () => {
    const last = items[items.length - 1];
    if (!last || loadingMore) return;
    setLoadingMore(true);
    const page = await fetchPage(last.created_at);
    setLoadingMore(false);
    if (page === null) {
      setError(LOAD_ERROR);
      return;
    }
    setError(null);
    setItems((prev) => [...prev, ...page.filter((p) => !prev.some((q) => q.id === p.id))]);
    setHasMore(hasMorePages(page.length));
  }, [fetchPage, items, loadingMore]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { items, loaded, hasMore, loadingMore, error, reload, loadMore };
}

/** The rider's own average and count (the average shows from 3 ratings). */
export function useMyRiderRating(enabled: boolean) {
  const [summary, setSummary] = useState<RiderRatingSummary | null>(null);

  const reload = useCallback(async () => {
    if (!enabled) return;
    const result = await getMyRiderRating();
    if (result.error === null) setSummary(result.data);
  }, [enabled]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { summary, reload };
}
