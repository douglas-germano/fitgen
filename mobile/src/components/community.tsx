/** Community building blocks: feed card, reaction bar, challenge card, settings row. */
import { useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import {
  Award,
  Droplets,
  Dumbbell,
  Flame,
  Globe,
  Heart,
  MessageCircle,
  MoreHorizontal,
  PenLine,
  Flag,
  UserPlus,
  Users,
  type LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, Switch, useWindowDimensions, View } from 'react-native';

import { Group, GroupRow, GroupTitle } from '@/components/grouped';
import { Photo } from '@/components/cinematic';
import { HairlineProgress, QuietTag } from '@/components/editorial';
import { Avatar, Row, Text } from '@/components/ui';
import { useLayout } from '@/constants/layout';
import { Radius, Spacing } from '@/constants/theme';
import { imageQueryOptions, imageUri, useBlockUser, useChallenges, useDeleteActivity, useReact, useReport, type ImagePayload } from '@/hooks/community';
import { api, API_URL, errorMessage } from '@/lib/api';
import { challengeWhen, describeActivity, imageAspect, metricUnit, timeAgo } from '@/lib/community';
import { AppActionSheet, AppAlert } from '@/lib/feedback';
import { useColors } from '@/providers/theme';
import type { Challenge, CommunityActivity } from '@/types/api';

const TYPE_ICONS: Record<string, { icon: LucideIcon }> = {
  workout_completed: { icon: Dumbbell },
  streak: { icon: Flame },
  achievement: { icon: Award },
  hydration_goal: { icon: Droplets },
  challenge_completed: { icon: Flag },
  group_joined: { icon: UserPlus },
  post: { icon: PenLine },
};

export const staticUrl = (path: string) =>
  /^https?:\/\//.test(path) ? path : `${API_URL.replace(/\/api\/?$/, '')}/static/${path.replace(/^\//, '')}`;

export const openProfile = (userId: string) => router.push(`/community/user/${userId}`);

/** Report / delete / block menu shared by feed cards and the post screen. */
export function useActivityMenu() {
  const del = useDeleteActivity();
  const report = useReport();
  const block = useBlockUser();
  return (a: CommunityActivity, after?: () => void) => {
    const options = a.is_mine ? ['Excluir publicação', 'Cancelar'] : ['Denunciar publicação', `Bloquear ${a.user.name.split(' ')[0]}`, 'Cancelar'];
    AppActionSheet.showActionSheetWithOptions(
      { options, cancelButtonIndex: options.length - 1, destructiveButtonIndex: a.is_mine ? 0 : [0, 1] },
      (index) => {
        if (a.is_mine && index === 0) {
          AppAlert.alert('Excluir publicação?', 'Ela some do feed de todo mundo.', [
            { text: 'Cancelar', style: 'cancel' },
            { text: 'Excluir', style: 'destructive', onPress: () => del.mutate(a.id, { onSuccess: after, onError: (e) => AppAlert.alert('Não foi possível excluir', errorMessage(e)) }) },
          ]);
        } else if (!a.is_mine && index === 0) {
          report.mutate({ target_type: 'activity', target_id: a.id }, {
            onSuccess: () => AppAlert.alert('Denúncia enviada', 'Obrigado! Nossa equipe vai analisar. Publicações com várias denúncias saem do ar automaticamente.'),
            onError: (e) => AppAlert.alert('Não foi possível enviar a denúncia', errorMessage(e)),
          });
        } else if (!a.is_mine && index === 1) {
          AppAlert.alert(`Bloquear ${a.user.name}?`, 'Vocês deixam de ver as publicações um do outro e a amizade é desfeita.', [
            { text: 'Cancelar', style: 'cancel' },
            { text: 'Bloquear', style: 'destructive', onPress: () => block.mutate({ userId: a.user.id, block: true }, { onSuccess: after, onError: (e) => AppAlert.alert('Não foi possível bloquear', errorMessage(e)) }) },
          ]);
        }
      },
    );
  };
}

/**
 * One quiet heart instead of a row of emojis: tap to like, tap again to undo. Older reactions of any kind
 * still count in the total and as "liked" for whoever gave them.
 */
export function ReactionBar({ activity, onComments }: { activity: CommunityActivity; onComments?: () => void }) {
  const Colors = useColors();
  const react = useReact();
  const liked = !!activity.my_reaction;
  const total = Object.values(activity.reactions ?? {}).reduce((sum, n) => sum + (n ?? 0), 0);
  const toggle = () => {
    Haptics.selectionAsync();
    react.mutate({ id: activity.id, kind: liked ? null : 'heart' }, {
      onError: (e) => AppAlert.alert('Não foi possível curtir', errorMessage(e)),
    });
  };
  return (
    <Row style={{ gap: Spacing.five }}>
      <Pressable onPress={toggle} disabled={react.isPending} accessibilityRole="button" accessibilityState={{ selected: liked }}
        accessibilityLabel={`${liked ? 'Descurtir' : 'Curtir'}${total ? `, ${total} ${total === 1 ? 'curtida' : 'curtidas'}` : ''}`} hitSlop={10}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, opacity: pressed ? 0.5 : 1 })}>
        <Heart size={22} strokeWidth={1.4} color={Colors.ink} fill={liked ? Colors.ink : 'transparent'} />
        {total > 0 && <Text style={{ fontSize: 14, lineHeight: 20, fontVariant: ['tabular-nums'] }}>{total}</Text>}
      </Pressable>
      {onComments && (
        <Pressable onPress={onComments} accessibilityRole="button" hitSlop={10}
          accessibilityLabel={activity.comment_count ? `${activity.comment_count} ${activity.comment_count === 1 ? 'comentário' : 'comentários'}` : 'Comentar'}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, opacity: pressed ? 0.5 : 1 })}>
          <MessageCircle size={21} strokeWidth={1.4} color={Colors.ink} />
          {activity.comment_count > 0 && <Text style={{ fontSize: 14, lineHeight: 20, fontVariant: ['tabular-nums'] }}>{activity.comment_count}</Text>}
        </Pressable>
      )}
    </Row>
  );
}

/**
 * Feed item in the Instagram style: no card, the post sits on the page background.
 * Header (author) → photo (4:5 or 9:16, with side margins) → reactions/comments → caption, closed by a hairline.
 */
export function ActivityCard({ activity: a, showGroup = true, detail = false }: { activity: CommunityActivity; showGroup?: boolean; detail?: boolean }) {
  const Colors = useColors();
  const menu = useActivityMenu();
  const { title, detail: line } = describeActivity(a);
  const open = detail ? undefined : () => router.push(`/community/activity/${a.id}`);
  const isPost = a.type === 'post';
  const kind = TYPE_ICONS[a.type] ?? { icon: Users };
  const KindIcon = kind.icon;

  return (
    <View style={{ gap: Spacing.three, paddingVertical: Spacing.four, borderBottomWidth: detail ? 0 : StyleSheet.hairlineWidth, borderBottomColor: Colors.line }}>
      <Row style={{ gap: Spacing.three }}>
        <Pressable onPress={() => openProfile(a.user.id)} accessibilityRole="button" accessibilityLabel={`Perfil de ${a.user.name}`} hitSlop={4}>
          <Avatar name={a.user.name} uri={a.user.profile_picture} size={36} />
        </Pressable>
        <Pressable style={{ flex: 1, gap: 1 }} onPress={() => openProfile(a.user.id)} accessibilityRole="button">
          <Text style={{ fontSize: 15, lineHeight: 20, fontWeight: '500' }} numberOfLines={1}>{a.user.name}</Text>
          <Row style={{ gap: 6 }}>
            <Text variant="caption" numberOfLines={1} style={{ flexShrink: 1 }}>
              {[timeAgo(a.created_at), showGroup ? a.group?.name : null].filter(Boolean).join(' · ')}
            </Text>
            {a.audience === 'public' ? <Globe size={11} color={Colors.inkMuted} accessibilityLabel="Público" /> : null}
          </Row>
        </Pressable>
        <Pressable onPress={() => menu(a, detail ? () => router.back() : undefined)} accessibilityRole="button" accessibilityLabel="Mais opções" hitSlop={10}
          style={({ pressed }) => ({ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? Colors.surfaceChip : 'transparent' })}>
          <MoreHorizontal size={18} color={Colors.inkMuted} />
        </Pressable>
      </Row>

      {!isPost && (
        <Pressable onPress={open} disabled={!open} accessibilityRole={open ? 'button' : undefined} accessibilityLabel={open ? 'Abrir publicação' : undefined}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.two, opacity: pressed ? 0.5 : 1 })}>
          <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: Colors.lineStrong }}>
            <KindIcon size={17} color={Colors.ink} strokeWidth={1.3} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={{ fontSize: 18, lineHeight: 24, fontWeight: '300' }} numberOfLines={3}>{title}</Text>
            {line ? <Text muted style={{ fontSize: 13, lineHeight: 18 }} numberOfLines={2}>{line}</Text> : null}
          </View>
        </Pressable>
      )}

      {a.image ? (
        <View>
          <ActivityImage id={a.id} aspect={imageAspect(a.payload?.ratio)} />
          {workoutOf(a) && <WorkoutOverlay workout={workoutOf(a)!} overlay />}
        </View>
      ) : workoutOf(a) ? <WorkoutOverlay workout={workoutOf(a)!} /> : null}

      <ReactionBar activity={a} onComments={open} />

      {a.text ? (
        <Pressable onPress={open} disabled={!open} accessibilityRole={open ? 'button' : undefined}>
          <Text style={{ fontSize: 15, lineHeight: 21 }} numberOfLines={detail ? undefined : 6}>
            <Text style={{ fontSize: 15, lineHeight: 21, fontWeight: '500' }}>{a.user.name.split(' ')[0]} </Text>
            {a.text}
          </Text>
        </Pressable>
      ) : null}
      {!detail && a.comment_count > 0 ? (
        <Pressable onPress={open} accessibilityRole="button" hitSlop={6}>
          <Text variant="caption">Ver {a.comment_count === 1 ? '1 comentário' : `os ${a.comment_count} comentários`}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function ChallengeCard({ challenge: c, onPress, largeCover = false }: {
  challenge: Challenge;
  onPress?: () => void;
  largeCover?: boolean;
}) {
  const Colors = useColors();
  const cover = useQuery({
    queryKey: ['community', 'challenge-image', c.id, c.cover_image],
    queryFn: () => api<ImagePayload>(`/community/challenges/${c.id}/image`),
    enabled: !!c.cover_image,
    ...imageQueryOptions,
  });
  const uri = imageUri(cover.data);
  const progress = c.my_progress ?? 0;
  const pct = c.target ? (progress / c.target) * 100 : 0;
  const Icon = c.completed ? Flag : c.is_public ? Globe : Users;
  return (
    <Pressable onPress={onPress ?? (() => router.push(`/community/challenge/${c.id}`))} accessibilityRole="button" accessibilityLabel={`Desafio ${c.title}`}
      style={({ pressed }) => ({ paddingVertical: Spacing.four, gap: Spacing.three, borderTopWidth: largeCover ? 0 : StyleSheet.hairlineWidth, borderTopColor: Colors.line, opacity: pressed ? 0.5 : 1 })}>
      {largeCover && (uri
        ? <Image source={{ uri }} contentFit="cover" cachePolicy={cover.data?.url ? 'disk' : 'none'}
          style={{ width: '100%', aspectRatio: 1.4, borderRadius: Radius.lg, borderCurve: 'continuous' }} />
        // No photo of its own: the outdoor cover, so a challenge always opens on a photo like every other screen.
        : <Photo cover="arlivre" style={{ width: '100%', aspectRatio: 1.4, borderRadius: Radius.lg, borderCurve: 'continuous' }} />)}
      <Row style={{ gap: Spacing.three }}>
        {largeCover ? null : uri ? (
          <Image source={{ uri }} contentFit="cover" cachePolicy={cover.data?.url ? 'disk' : 'none'}
            style={{ width: 40, height: 40, borderRadius: Radius.sm }} />
        ) : (
          <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: c.completed || c.joined ? Colors.ink : Colors.lineStrong }}>
            <Icon size={18} color={Colors.ink} strokeWidth={1.3} />
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={largeCover ? { fontSize: 28, lineHeight: 33, fontWeight: '300', letterSpacing: -0.7 } : { fontSize: 18, lineHeight: 24, fontWeight: '300' }} numberOfLines={largeCover ? 3 : 1}>{c.title}</Text>
          <Text muted style={{ fontSize: 13, lineHeight: 18 }} numberOfLines={1}>
            {[c.is_public ? 'FitGen' : c.group?.name, challengeWhen(c), `${c.participant_count} ${c.participant_count === 1 ? 'participante' : 'participantes'}`].filter(Boolean).join(' · ')}
          </Text>
        </View>
        {c.completed ? <QuietTag label="Concluído" /> : null}
      </Row>
      {c.joined ? (
        <View style={{ gap: Spacing.two }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text muted style={{ fontSize: 13 }}>Seu progresso</Text>
            <Text style={{ fontSize: 13, fontVariant: ['tabular-nums'] }}>
              {Math.min(progress, c.target)} de {c.target} {metricUnit(c.metric)}
            </Text>
          </Row>
          <HairlineProgress value={pct / 100} />
        </View>
      ) : (
        <Text muted style={{ fontSize: 13 }}>Meta de {c.target} {metricUnit(c.metric)}, no seu ritmo</Text>
      )}
    </Pressable>
  );
}

/** Label + caption + native switch, for privacy settings. */
export function SwitchRow({ title, caption, value, onChange, disabled }: {
  title: string;
  caption?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  const Colors = useColors();
  return (
    <Row style={{ gap: Spacing.three, paddingHorizontal: Spacing.four, paddingVertical: Spacing.three, minHeight: 56 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontSize: 16, lineHeight: 22 }}>{title}</Text>
        {caption ? <Text muted style={{ fontSize: 13, lineHeight: 18 }}>{caption}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        accessibilityLabel={title}
        trackColor={{ false: Colors.line, true: Colors.volt }}
        thumbColor={Colors.surface}
        ios_backgroundColor={Colors.line}
      />
    </Row>
  );
}


export type PostWorkout = { title: string; minutes?: number; kcal?: number; sets?: number };

/** The finished-workout card attached to a post, if any. */
export function workoutOf(a: Pick<CommunityActivity, 'payload'>): PostWorkout | null {
  const w = a.payload?.workout as PostWorkout | undefined;
  return w && typeof w.title === 'string' ? w : null;
}

/** "TREINO · Treino A · 45 min · 320 kcal · 18 séries": over the bottom of the photo, or as a card without one. */
export function WorkoutOverlay({ workout, overlay = false }: { workout: PostWorkout; overlay?: boolean }) {
  const Colors = useColors();
  const ink = overlay ? Colors.onBadge : Colors.ink;
  const stats = [
    workout.minutes != null ? { value: String(workout.minutes), label: 'min' } : null,
    workout.kcal != null ? { value: String(workout.kcal), label: 'kcal' } : null,
    workout.sets != null ? { value: String(workout.sets), label: workout.sets === 1 ? 'série' : 'séries' } : null,
  ].filter(Boolean) as { value: string; label: string }[];
  return <View accessible accessibilityLabel={`Treino concluído: ${workout.title}. ${stats.map((s) => `${s.value} ${s.label}`).join(', ')}`}
    style={[{ gap: 6 },
      overlay
        ? { position: 'absolute', left: Spacing.three, right: Spacing.three, bottom: Spacing.three, padding: Spacing.four, borderRadius: Radius.md, borderCurve: 'continuous', backgroundColor: 'rgba(27,21,17,0.62)' }
        : { paddingVertical: Spacing.four, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: Colors.lineStrong }]}>
    <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
      <Text style={{ fontSize: 13, lineHeight: 18 }} color={ink}>Treino concluído</Text>
      <Text style={{ fontSize: 11, letterSpacing: 0.4 }} color={ink}>FitGen</Text>
    </Row>
    <Text style={{ fontSize: 22, lineHeight: 27, fontWeight: '300', letterSpacing: -0.5 }} color={ink} numberOfLines={2}>{workout.title}</Text>
    {stats.length > 0 && <Row style={{ gap: Spacing.five }}>
      {stats.map((st) => <Row key={st.label} style={{ alignItems: 'baseline', gap: 3 }}>
        <Text style={{ fontSize: 22, lineHeight: 26, fontWeight: '300', fontVariant: ['tabular-nums'] }} color={ink}>{st.value}</Text>
        <Text style={{ fontSize: 12 }} color={ink}>{st.label}</Text>
      </Row>)}
    </Row>}
  </View>;
}

function ActivityImage({ id, aspect }: { id: string; aspect: number }) {
  const { wide } = useLayout();
  const { height } = useWindowDimensions();
  // On a tablet the whole photo fits the screen, lying down too, with the author and the caption near it.
  const maxWidth = wide ? Math.round(height * 0.7 * aspect) : undefined;
  const query = useQuery({ queryKey: ['community', 'image', id], queryFn: () => api<ImagePayload>(`/community/activities/${id}/image`), ...imageQueryOptions });
  const uri = imageUri(query.data);
  if (!uri) return <View style={{ width: '100%', maxWidth, aspectRatio: aspect, alignItems: 'center', justifyContent: 'center', backgroundColor: undefined }}><Text variant="caption">{query.error ? 'Foto indisponível' : 'Carregando foto…'}</Text></View>;
  return <Image source={{ uri, cacheKey: `post-${id}` }} cachePolicy={query.data?.url ? 'disk' : 'none'} recyclingKey={id} style={{ width: '100%', maxWidth, aspectRatio: aspect, borderRadius: Radius.lg, borderCurve: 'continuous' }} contentFit="cover" accessibilityLabel="Foto da publicação" />;
}

/** Titled list of challenge cards with loading, error and empty states as group rows. */
export function ChallengeSection({ title, query, empty }: { title: string; query: ReturnType<typeof useChallenges>; empty: string }) {
  return <View style={{ gap: Spacing.three }}>
    <GroupTitle title={title} />
    {query.isLoading && <Group><GroupRow icon={Flag} title="Carregando desafios…" /></Group>}
    {query.error && <Group><GroupRow icon={Flag} title="Não foi possível carregar" caption="Toque para tentar novamente" onPress={() => query.refetch()} /></Group>}
    {query.data?.length === 0 && <Group><GroupRow icon={Flag} title="Nenhum desafio" caption={empty} captionLines={3} /></Group>}
    {query.data?.map(c => <ChallengeCard key={c.id} challenge={c} />)}
  </View>;
}
