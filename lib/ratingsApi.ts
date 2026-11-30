import { friendlyRatingError } from '@/lib/history';
import { supabase } from '@/lib/supabase';

type Result<T> = { data: T; error: null } | { data: null; error: string };

function fail<T>(message: string | undefined): Result<T> {
  return { data: null, error: friendlyRatingError(message) };
}

export type OrderRating = {
  score: number | null;
  comment: string | null;
  rated_at: string | null;
  can_rate: boolean;
};

export type RiderRatingSummary = { average: number | null; rating_count: number };

/** The customer rates the order's rider. The server decides who is rated and when. */
export async function rateOrder(orderId: string, score: number, comment: string): Promise<Result<true>> {
  const { error } = await supabase.rpc('rate_order', {
    p_order_id: orderId,
    p_score: score,
    p_comment: comment.trim() === '' ? undefined : comment.trim(),
  });
  return error ? fail(error.message) : { data: true, error: null };
}

export async function getOrderRating(orderId: string): Promise<Result<OrderRating | null>> {
  const { data, error } = await supabase.rpc('get_order_rating', { p_order_id: orderId });
  if (error) return fail(error.message);
  return { data: (data?.[0] as OrderRating | undefined) ?? null, error: null };
}

export async function getMyRiderRating(): Promise<Result<RiderRatingSummary>> {
  const { data, error } = await supabase.rpc('get_my_rider_rating');
  if (error) return fail(error.message);
  const row = data?.[0] as RiderRatingSummary | undefined;
  return {
    data: { average: row?.average === null || row?.average === undefined ? null : Number(row.average), rating_count: row?.rating_count ?? 0 },
    error: null,
  };
}
