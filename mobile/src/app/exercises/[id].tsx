import * as WebBrowser from 'expo-web-browser';
import { useLocalSearchParams } from 'expo-router';
import { BookOpen, History, Lock, Play } from 'lucide-react-native';
import { View } from 'react-native';

import { Panel, SetLine } from '@/components/cinematic';
import { PlainList, SectionTitle } from '@/components/editorial';
import { ExerciseFigure } from '@/components/exercise-figure';
import { ExerciseGuide } from '@/components/exercise-guide';
import { BackBar, Group, GroupRow, SCREEN_COLUMN } from '@/components/grouped';
import { Button, Page, PageSkeleton, QueryError, Text, LargeTitle } from '@/components/ui';
import { useColors } from '@/providers/theme';
import { Spacing } from '@/constants/theme';
import { useExerciseLibrary, useLibraryExerciseHistory } from '@/hooks/queries';
import { usePremium } from '@/hooks/use-premium';
import { isPremiumRequired } from '@/lib/api';
import { CATEGORY_LABELS, equipmentLabel, LEVEL_LABELS, muscleLabel } from '@/lib/exercise-library';
import { openPremiumSheet } from '@/lib/premium-sheet';
import { formatDayMonth } from '@/lib/workout';

export default function ExerciseDetailScreen() {
  const Colors = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const library = useExerciseLibrary();
  const exercise = library.data?.find((ex) => ex.id === id);

  if (library.isLoading) return <PageSkeleton back tab={false} />;
  if (library.error && !library.data) return <QueryError title="Exercício" back error={library.error} onRetry={library.refetch} />;
  if (!exercise) {
    return (
      <Page tab={false} topBar={<BackBar />} contentStyle={SCREEN_COLUMN}>
        <Group>
          <GroupRow icon={BookOpen} title="Exercício não encontrado na biblioteca" />
        </Group>
      </Page>
    );
  }

  const muscles = exercise.muscle_groups.map(muscleLabel);
  // The body itself is always there: it is only worth a line when nothing else is needed.
  const gear = exercise.equipment_needed.filter((e) => e !== 'bodyweight').map(equipmentLabel);

  return (
    <Page
      tab={false}
      topBar={<BackBar />}
      hero={exercise.animation_url ? <ExerciseFigure url={exercise.animation_url} name={exercise.name} /> : undefined}
      lightHero
      contentStyle={{ ...SCREEN_COLUMN, gap: 40 }}
      floatingFooter
      footer={exercise.video_url ? (
        <Button floating size="lg" icon={Play} title="Ver vídeo" onPress={() => WebBrowser.openBrowserAsync(exercise.video_url!)} />
      ) : undefined}>
      <View style={{ gap: Spacing.six }}>
        <View style={{ gap: Spacing.two }}>
          <Text muted style={{ fontSize: 15, lineHeight: 21 }}>{[CATEGORY_LABELS[exercise.category], LEVEL_LABELS[exercise.difficulty_level]].filter(Boolean).join(' · ')}</Text>
          <LargeTitle title={exercise.name} lines={3} />
          {exercise.description ? <Text style={{ fontSize: 17, lineHeight: 26, marginTop: Spacing.one }} color={Colors.inkBody}>{exercise.description}</Text> : null}
        </View>
        <PlainList>
          {muscles.length ? <Fact label="Trabalha" value={sentence(muscles)} /> : null}
          <Fact label="Você usa" value={gear.length ? sentence(gear) : 'Só o seu corpo'} />
        </PlainList>
      </View>

      <ExerciseGuide exercise={exercise} />
      <ExerciseHistory id={exercise.id} />
    </Page>
  );
}

/** "Flexores do quadril, quadríceps e glúteos" */
function sentence(words: string[]) {
  const [first, ...rest] = words;
  const all = [first, ...rest.map((w) => w.charAt(0).toLowerCase() + w.slice(1))];
  return all.length > 1 ? `${all.slice(0, -1).join(', ')} e ${all.at(-1)}` : first;
}

/** A quiet label with its answer beside it. */
function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={{ flexDirection: 'row', gap: Spacing.four, paddingVertical: Spacing.three + 2 }}>
      <Text muted style={{ width: 80, fontSize: 15, lineHeight: 22 }}>{label}</Text>
      <Text style={{ flex: 1, fontSize: 15, lineHeight: 22 }}>{value}</Text>
    </View>
  );
}

function ExerciseHistory({ id }: { id: string }) {
  const Colors = useColors();
  const { isPremium, loading } = usePremium();
  const history = useLibraryExerciseHistory(id, !loading && isPremium);
  const sessions = history.data?.pages.flatMap((page) => page.sessions) ?? [];

  return (
    <View style={{ gap: Spacing.three }}>
      <SectionTitle title="Seu histórico" />
      {loading ? <Text muted>Carregando acesso…</Text> : !isPremium || isPremiumRequired(history.error) ? (
        <Group>
          <GroupRow icon={Lock} title="Histórico Premium" captionLines={3}
            caption="Acompanhe sua evolução neste exercício: datas, séries, cargas e repetições."
            onPress={() => openPremiumSheet('exercise_history')} />
        </Group>
      ) : history.isLoading ? <Text muted>Carregando histórico…</Text> : (
        <>
          {sessions.map((session) => (
            <Panel key={session.id}>
              <Text font="display" color={Colors.volt} style={{ fontSize: 15, lineHeight: 20, fontWeight: '600' }}>{formatDayMonth(session.started_at)}</Text>
              {session.sets.map((set) => (
                <SetLine key={set.id} label={`Série ${set.set_number}`}
                  value={set.weight_kg ? `${set.weight_kg.toLocaleString('pt-BR')} kg × ${set.reps}` : `${set.reps} reps`} />
              ))}
            </Panel>
          ))}
          {history.error ? (
            <>
              <Text muted>Não foi possível carregar o histórico.</Text>
              <Button title="Tentar novamente" variant="soft"
                onPress={() => { if (history.isFetchNextPageError) void history.fetchNextPage(); else void history.refetch(); }} />
            </>
          ) : sessions.length === 0 ? (
            <Group>
              <GroupRow icon={History} title="Sua primeira série aparece aqui" captionLines={3}
                caption="É só finalizar um treino com este exercício." />
            </Group>
          ) : null}
          {history.hasNextPage && !history.isFetchNextPageError ? (
            <Button title="Carregar mais" variant="soft" loading={history.isFetchingNextPage} onPress={() => history.fetchNextPage()} />
          ) : null}
        </>
      )}
    </View>
  );
}

