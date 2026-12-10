import * as WebBrowser from 'expo-web-browser';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { BookOpen, History, Lock, Play } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { ExerciseGuide } from '@/components/exercise-guide';
import { Panel, SetLine, Tag } from '@/components/cinematic';
import { BackBar, Group, GROUP_RADIUS, GroupRow, GroupTitle, SCREEN_COLUMN } from '@/components/grouped';
import { Button, Page, PageSkeleton, QueryError, Text } from '@/components/ui';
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
  const [failedAnimation, setFailedAnimation] = useState<string>();

  if (library.isLoading) return <PageSkeleton title="Exercício" back tab={false} />;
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

  const [primary, ...secondary] = exercise.muscle_groups;

  return (
    <Page
      tab={false}
      topBar={<BackBar />}
      contentStyle={SCREEN_COLUMN}
      footer={exercise.video_url ? (
        <Button size="lg" icon={Play} title="Ver vídeo" onPress={() => WebBrowser.openBrowserAsync(exercise.video_url!)} />
      ) : undefined}>
      {exercise.animation_url ? (
        <View style={{ alignSelf: 'center', width: '100%', aspectRatio: 1, backgroundColor: '#fff', borderRadius: GROUP_RADIUS, borderCurve: 'continuous', borderWidth: 1, borderColor: Colors.line, overflow: 'hidden', justifyContent: 'center' }}>
          {failedAnimation === exercise.animation_url ? (
            <Text style={{ textAlign: 'center', color: '#303030', padding: Spacing.four }}>Animação indisponível no momento.</Text>
          ) : (
            <Image source={exercise.animation_url} autoplay contentFit="contain"
              accessibilityLabel={`Demonstração de ${exercise.name}`}
              style={{ width: '100%', height: '100%' }}
              onError={() => setFailedAnimation(exercise.animation_url ?? undefined)} />
          )}
        </View>
      ) : null}
      <View style={{ gap: Spacing.three }}>
        <View style={{ gap: 4 }}>
          <Text accessibilityRole="header" font="display" style={{ fontSize: 32, lineHeight: 38, fontWeight: '700', textTransform: 'uppercase' }} numberOfLines={3} adjustsFontSizeToFit>{exercise.name}</Text>
          {primary ? <Text font="display" color={Colors.volt} style={{ fontSize: 18, lineHeight: 23, fontWeight: '500' }}>{muscleLabel(primary)}</Text> : null}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
          {[...secondary.map(muscleLabel), ...exercise.equipment_needed.map(equipmentLabel), LEVEL_LABELS[exercise.difficulty_level], CATEGORY_LABELS[exercise.category]]
            .filter(Boolean).map((tag, i) => <Tag key={`${tag}-${i}`} text={tag} />)}
        </View>
        {exercise.description ? <Text style={{ fontSize: 14, lineHeight: 22 }} color={Colors.inkBody}>{exercise.description}</Text> : null}
      </View>

      <ExerciseGuide exercise={exercise} />
      <ExerciseHistory id={exercise.id} />
    </Page>
  );
}

function ExerciseHistory({ id }: { id: string }) {
  const Colors = useColors();
  const { isPremium, loading } = usePremium();
  const history = useLibraryExerciseHistory(id, !loading && isPremium);
  const sessions = history.data?.pages.flatMap((page) => page.sessions) ?? [];

  return (
    <View style={{ gap: Spacing.three }}>
      <GroupTitle title="Seu histórico" />
      {loading ? <Text muted>Carregando acesso…</Text> : !isPremium || isPremiumRequired(history.error) ? (
        <Group>
          <GroupRow icon={Lock} title="Histórico Premium" captionLines={3}
            caption="Veja as datas, séries, cargas e repetições dos seus treinos neste exercício."
            onPress={() => openPremiumSheet('exercise_history')} />
        </Group>
      ) : history.isLoading ? <Text muted>Carregando histórico…</Text> : (
        <>
          {sessions.map((session) => (
            <Panel key={session.id}>
              <Text font="display" color={Colors.volt} style={{ fontSize: 15, lineHeight: 20, fontWeight: '600', textTransform: 'uppercase' }}>{formatDayMonth(session.started_at)}</Text>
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
              <GroupRow icon={History} title="Nenhuma série ainda" captionLines={3}
                caption="As séries aparecem aqui depois que você finalizar um treino com este exercício." />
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

