import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { TextField } from '@/components/TextField';
import { colors, spacing } from '@/constants/theme';
import type { PaymentStatus } from '@/lib/delivery';
import { RATING_COMMENT_MAX, ratingCommentError, STAR_SCORES, stars } from '@/lib/history';
import type { OrderStatus } from '@/lib/orders';
import { getOrderRating, rateOrder, type OrderRating } from '@/lib/ratingsApi';
import { Text } from '@/components/ui/Text';

type RatingCardProps = {
  orderId: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
};

/** After a successful delivery the customer rates the rider once, 1 to 5 stars. */
export function RatingCard({ orderId, status, paymentStatus }: RatingCardProps) {
  const delivered = (status === 'delivered' || status === 'completed') && paymentStatus === 'paid';
  const [rating, setRating] = useState<OrderRating | null>(null);
  const [score, setScore] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!delivered) return;
    const result = await getOrderRating(orderId);
    if (result.error === null) setRating(result.data);
  }, [delivered, orderId]);

  useEffect(() => {
    load();
  }, [load]);

  if (!delivered || !rating) return null;

  if (rating.score !== null) {
    return (
      <View style={styles.card}>
        <Text style={styles.eyebrow}>Your rating</Text>
        <Text style={styles.stars} accessibilityLabel={`You rated ${rating.score} out of 5`}>
          {stars(rating.score)}
        </Text>
        {rating.comment ? <Text style={styles.body}>{rating.comment}</Text> : null}
      </View>
    );
  }

  if (!rating.can_rate) return null;

  const commentProblem = ratingCommentError(comment);

  async function submit() {
    if (score === null) {
      setError('Choose from one to five stars.');
      return;
    }
    if (commentProblem) {
      setError(`${commentProblem}.`);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await rateOrder(orderId, score, comment);
    setBusy(false);
    if (result.error !== null) setError(result.error);
    load();
  }

  return (
    <View style={styles.card}>
      <Text style={styles.eyebrow}>Rate your rider</Text>
      <Text style={styles.body}>How was this delivery? You can rate it once.</Text>
      <View style={styles.starRow}>
        {STAR_SCORES.map((n) => (
          <Pressable
            key={n}
            accessibilityRole="button"
            accessibilityLabel={`${n} out of 5`}
            accessibilityState={{ selected: score === n }}
            onPress={() => setScore(n)}
            hitSlop={6}
          >
            <Text style={[styles.star, score !== null && n <= score ? styles.starOn : null]}>
              {score !== null && n <= score ? '★' : '☆'}
            </Text>
          </Pressable>
        ))}
      </View>
      <TextField
        label="Comment (optional)"
        value={comment}
        onChangeText={setComment}
        maxLength={RATING_COMMENT_MAX + 20}
        multiline
        error={comment.trim() ? commentProblem : null}
      />
      <Button title="Send rating" onPress={submit} loading={busy} disabled={score === null} />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: 12, padding: spacing.md, gap: spacing.sm },
  eyebrow: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase' },
  body: { fontSize: 15, color: colors.text },
  stars: { fontSize: 24, color: colors.primary },
  starRow: { flexDirection: 'row', gap: spacing.md },
  star: { fontSize: 36, color: colors.border },
  starOn: { color: colors.primary },
  error: { fontSize: 14, color: colors.danger },
});
