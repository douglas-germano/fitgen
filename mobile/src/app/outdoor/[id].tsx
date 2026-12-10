import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { OutdoorMap } from '@/components/outdoor-map';
import { OutdoorShare } from '@/components/outdoor-share';
import { MetricRow, Section } from '@/components/cinematic';
import { SCREEN_COLUMN } from '@/components/grouped';
import { Button, Page, PageSkeleton, QueryError, Row, Text, TopBar } from '@/components/ui';
import { useColors } from '@/providers/theme';
import { Spacing } from '@/constants/theme';
import { useProfile } from '@/hooks/queries';
import { api } from '@/lib/api';
import { elapsedLabel, OUTDOOR_NAMES, paceLabel, speedLabel } from '@/lib/outdoor';
import { syncOutdoor } from '@/lib/outdoor-api';
import { readPending, type OutdoorRecord } from '@/lib/outdoor-recording';

export default function OutdoorDetailScreen() {
  const Colors = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const owner = useProfile().data?.id;
  const client = useQueryClient();
  const detail = useQuery({
    queryKey: ['outdoor-detail', owner, id],
    enabled: !!owner && !!id,
    initialData: () => {
      const pending = owner && readPending(owner).find((record) => record.id === id);
      return pending ? { record: pending, pending: true } : undefined;
    },
    initialDataUpdatedAt: 0,
    queryFn: async () => {
      const pending = readPending(owner!).find((record) => record.id === id);
      if (pending) {
        try {
          const saved = await syncOutdoor(owner!, pending);
          void client.invalidateQueries({ queryKey: ['workout-history'] });
          return { record: saved, pending: false };
        } catch {
          return { record: pending, pending: true };
        }
      }
      return { record: await api<OutdoorRecord>(`/exercises/outdoor/${encodeURIComponent(id!)}`), pending: false };
    },
  });

  if (detail.error) return <QueryError title="Resumo da atividade" back error={detail.error} onRetry={detail.refetch} />;
  if (!detail.data) return <PageSkeleton title="Resumo da atividade" back tab={false} />;

  const { record, pending } = detail.data;
  const date = new Date(record.started_at).toLocaleString('pt-BR', { dateStyle: 'long', timeStyle: 'short' });

  const speed = speedLabel(record.duration_seconds, record.distance_meters);

  return (
    <Page
      topBar={<TopBar title={record.outdoor_type ? OUTDOOR_NAMES[record.outdoor_type].title : 'Atividade'} back />}
      contentStyle={{ ...SCREEN_COLUMN, gap: Spacing.five }}
      footer={<Button title="Ver histórico" variant="outline" size="lg" onPress={() => router.dismissTo('/workout/history')} />}>
      <OutdoorMap route={record.route} emptyMessage="Nenhum ponto de GPS foi registrado nesta sessão." />

      <View style={{ gap: 4 }}>
        <Text font="display" color={Colors.volt} style={{ fontSize: 18, lineHeight: 23, fontWeight: '600', textTransform: 'uppercase' }}>
          {record.outdoor_type ? OUTDOOR_NAMES[record.outdoor_type].title : record.workout_name}
        </Text>
        <Row style={{ alignItems: 'baseline', gap: 4 }}>
          <Text font="display" accessibilityRole="header" style={{ fontSize: 64, lineHeight: 72, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
            {(record.distance_meters / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </Text>
          <Text font="display" muted style={{ fontSize: 22, fontWeight: '500' }}>KM</Text>
        </Row>
        <Text muted style={{ fontSize: 13 }}>{date.charAt(0).toUpperCase() + date.slice(1)}</Text>
      </View>

      <MetricRow items={[
        { value: elapsedLabel(record.duration_seconds), label: 'Tempo' },
        record.outdoor_type === 'bike'
          ? { value: speed.replace(' km/h', ''), unit: 'km/h', label: 'Velocidade média' }
          : { value: paceLabel(record.duration_seconds, record.distance_meters).replace(' /km', ''), unit: '/km', label: 'Ritmo médio' },
        record.calories === null
          ? { value: speed.replace(' km/h', ''), unit: 'km/h', label: 'Velocidade' }
          : { value: String(record.calories), unit: 'kcal', label: 'Calorias' },
      ]} />

      <OutdoorShare key={record.id} record={record} />
      {pending && (
        <Section title="Sincronização pendente">
          <Text muted>Esta atividade está salva no aparelho.</Text>
          <Button title="Tentar sincronizar" variant="outline" loading={detail.isFetching} onPress={() => void detail.refetch()} />
        </Section>
      )}
    </Page>
  );
}
