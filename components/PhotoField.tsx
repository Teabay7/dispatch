import { useEffect, useState } from 'react';
import { Camera, ImagePlus, Images, RotateCw } from 'lucide-react-native';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { ProgressBar } from '@/components/ProgressBar';
import { Banner } from '@/components/ui/Banner';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { StatusPill } from '@/components/ui/StatusPill';
import { colors, radius, spacing } from '@/constants/theme';
import { KYC_BUCKET } from '@/lib/kyc';
import { supabase } from '@/lib/supabase';
import type { PhotoSource, PhotoState } from '@/lib/useKycPhoto';
import { Text } from '@/components/ui/Text';

// Signed URLs for previews of already-submitted photos expire quickly.
const PREVIEW_URL_SECONDS = 60;

type PhotoFieldProps = {
  label: string;
  hint: string;
  state: PhotoState;
  /** Selfie: camera only. ID: camera or gallery. */
  sources: PhotoSource[];
  onChoose: (source: PhotoSource) => void;
  onRetry: () => void;
  disabled?: boolean;
};

export function PhotoField({ label, hint, state, sources, onChoose, onRetry, disabled = false }: PhotoFieldProps) {
  const previewUri = usePreviewUri(state);
  const busy = state.kind === 'working';
  const hasPhoto = state.kind === 'uploaded' || state.kind === 'existing';

  return (
    <Card>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.label}>{label}</Text>
          <Text style={styles.hint}>{hint}</Text>
        </View>
        {hasPhoto ? <StatusPill tone="success" label="Added" /> : null}
      </View>

      {previewUri ? (
        <Image
          source={{ uri: previewUri }}
          style={styles.preview}
          resizeMode="cover"
          accessibilityLabel={`${label} preview`}
        />
      ) : (
        <View style={styles.empty}>
          <Icon icon={ImagePlus} size={32} color={colors.inkMuted} />
          <Text style={styles.hint}>No photo yet</Text>
        </View>
      )}

      {state.kind === 'working' ? (
        <View style={styles.status}>
          {state.step === 'compressing' ? (
            <View style={styles.row}>
              <ActivityIndicator color={colors.adire} />
              <Text style={styles.hint}>Preparing photo…</Text>
            </View>
          ) : (
            <>
              <Text style={styles.hint}>Uploading… {Math.round(state.progress * 100)}%</Text>
              <ProgressBar progress={state.progress} />
            </>
          )}
        </View>
      ) : null}

      {state.kind === 'failed' ? (
        <Banner tone="danger" title={state.message}>
          {state.canRetryUpload ? (
            <Button title="Retry upload" icon={RotateCw} variant="secondary" onPress={onRetry} disabled={disabled} />
          ) : null}
        </Banner>
      ) : null}

      <View style={styles.row}>
        {sources.includes('camera') ? (
          <View style={styles.flex}>
            <Button
              title={hasPhoto ? 'Retake photo' : 'Take photo'}
              icon={Camera}
              variant={hasPhoto ? 'secondary' : 'primary'}
              onPress={() => onChoose('camera')}
              disabled={busy || disabled}
            />
          </View>
        ) : null}
        {sources.includes('library') ? (
          <View style={styles.flex}>
            <Button
              title="Choose from gallery"
              icon={Images}
              variant="secondary"
              onPress={() => onChoose('library')}
              disabled={busy || disabled}
            />
          </View>
        ) : null}
      </View>
    </Card>
  );
}

/** Local preview for new photos; a short-lived signed URL for already-submitted ones. */
function usePreviewUri(state: PhotoState): string | null {
  const existingPath = state.kind === 'existing' ? state.path : null;
  const [signedUrl, setSignedUrl] = useState<string | null>(null);

  useEffect(() => {
    setSignedUrl(null);
    if (!existingPath) return;
    let active = true;
    supabase.storage
      .from(KYC_BUCKET)
      .createSignedUrl(existingPath, PREVIEW_URL_SECONDS)
      .then(({ data }) => {
        if (active && data) setSignedUrl(data.signedUrl);
      });
    return () => {
      active = false;
    };
  }, [existingPath]);

  if (state.kind === 'existing') return signedUrl;
  if (state.kind === 'empty') return null;
  return state.previewUri;
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.s3 },
  headerText: { flex: 1, gap: 2 },
  label: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: colors.ink },
  hint: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  preview: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md, backgroundColor: colors.surfaceSunken },
  empty: {
    width: '100%',
    aspectRatio: 4 / 3,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.lineStrong,
    backgroundColor: colors.surfaceSunken,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.s2,
  },
  status: { gap: spacing.s2 },
  row: { flexDirection: 'row', gap: spacing.s2, alignItems: 'center' },
  flex: { flex: 1 },
});
