import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Bike, Footprints, Route, Zap } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { Photo } from '@/components/cinematic';
import { Group, GroupRow, SCREEN_COLUMN } from '@/components/grouped';
import { Page, PageSkeleton, QueryError, Row, Text, TopBar } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useWorkoutHistory } from '@/hooks/queries';
import { api, errorMessage } from '@/lib/api';
import { AppAlert } from '@/lib/feedback';
import { elapsedLabel, OUTDOOR_NAMES, paceLabel, speedLabel } from '@/lib/outdoor';
import { formatDayMonth, isSameDay, WEEKDAY_LONG } from '@/lib/workout';
import { useColors } from '@/providers/theme';

const ICONS = { run: Zap, walk: Footprints, bike: Bike } as const;

function relativeDay(d: Date) {
  const now = new Date();
  if (isSameDay(d, now)) return 'Hoje';
  if (isSameDay(d, new Date(now.getTime() - 86400_000))) return 'Ontem';
  return WEEKDAY_LONG[d.getDay()];
}

/** "Ao ar livre" (iPhone `OutdoorHistoryView`): runs, walks and rides, long press to delete. */
export default function OutdoorHistoryScreen() {
  const Colors = useColors();
  const qc = useQueryClient();
  const history = useWorkoutHistory();
  if (history.isLoading) return <PageSkeleton title="Ao ar livre" back tab={false} />;
  if (history.error) return <QueryError title="Ao ar livre" back error={history.error} onRetry={history.refetch} />;
  const records = (history.data ?? []).filter((s) => s.outdoor_type).sort((a, b) => b.started_at.localeCompare(a.started_at));

  const remove = (id: string) => AppAlert.alert('Excluir esta atividade?', 'O percurso e as métricas serão apagados. Isso não remove o treino do app Saúde.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Excluir', style: 'destructive', onPress: async () => {
      try {
        await api(`/exercises/outdoor/${encodeURIComponent(id)}`, { method: 'DELETE' });
        void qc.invalidateQueries({ queryKey: ['workout-history'] });
      } catch (e) { AppAlert.alert('Não foi possível excluir', errorMessage(e)); }
    } },
  ]);

  return (
    <Page tab={false} topBar={<TopBar title="Ao ar livre" back />} refreshing={history.isRefetching} onRefresh={history.refetch}
      contentStyle={{ ...SCREEN_COLUMN, gap: Spacing.two }}>
      {records.length === 0 ? (
        <Group>
          <GroupRow icon={Route} title="Nenhuma atividade ainda" caption="Suas corridas, caminhadas e pedais dos últimos 90 dias aparecem aqui."
            onPress={() => router.push('/outdoor')} />
        </Group>
      ) : records.map((r) => {
        const type = r.outdoor_type!;
        const Icon = ICONS[type];
        const meters = r.distance_meters ?? 0;
        const d = new Date(r.started_at);
        return (
          <Pressable key={r.id} onPress={() => router.push({ pathname: '/outdoor/[id]', params: { id: r.id } })} onLongPress={() => remove(r.id)}
            accessibilityRole="button" accessibilityHint="Toque e segure para excluir"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.line, backgroundColor: pressed ? Colors.surfaceChip : Colors.surfaceSunken })}>
            <View>
              <Photo cover="cardio" style={{ width: 68, height: 68, borderRadius: Radius.md - 4 }} />
              <View style={{ position: 'absolute', right: -4, bottom: -4, width: 22, height: 22, borderRadius: 11, backgroundColor: Colors.volt, alignItems: 'center', justifyContent: 'center' }}>
                <Icon size={11} color={Colors.onVolt} strokeWidth={2.8} />
              </View>
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <Text font="display" style={{ fontSize: 17, lineHeight: 22, fontWeight: '600', textTransform: 'uppercase' }}>{OUTDOOR_NAMES[type].title}</Text>
              <Text muted style={{ fontSize: 12 }}>{relativeDay(d)}, {formatDayMonth(d, false)}</Text>
              {meters < 50 && <Text muted style={{ fontSize: 10 }}>Toque e segure para excluir</Text>}
            </View>
            <View style={{ alignItems: 'flex-end', gap: 3 }}>
              <Row style={{ alignItems: 'baseline', gap: 3 }}>
                <Text font="display" style={{ fontSize: 24, lineHeight: 30, fontWeight: '600' }}>{(meters / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</Text>
                <Text font="display" muted style={{ fontSize: 12, fontWeight: '500' }}>km</Text>
              </Row>
              <Text muted style={{ fontSize: 11 }}>
                {elapsedLabel(r.duration_seconds)} · {type === 'bike' ? speedLabel(r.duration_seconds, meters) : paceLabel(r.duration_seconds, meters)}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </Page>
  );
}
