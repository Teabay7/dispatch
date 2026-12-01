import { HistoryList } from '@/components/HistoryList';
import { RiderHistoryCard } from '@/components/RiderHistoryCard';
import { Screen } from '@/components/Screen';
import { useHomeData } from '@/lib/homeData';

/** Rider tab: rating and past jobs. */
export default function JobsTab() {
  const home = useHomeData();
  return (
    <Screen>
      {home.kycState === 'approved' ? (
        <RiderHistoryCard summary={home.riderRating.summary} />
      ) : null}
      <HistoryList role="rider" />
    </Screen>
  );
}
