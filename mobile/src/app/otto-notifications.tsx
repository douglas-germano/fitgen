import { Bell, ChevronDown, ChevronUp, Clock, Droplet, Dumbbell, Flame, Moon, Sun, Utensils, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { SwitchRow } from '@/components/community';
import { ScreenHeader } from '@/components/cinematic';
import { BackBar, Group, GroupRow, SCREEN_COLUMN } from '@/components/grouped';
import { useColors } from '@/providers/theme';
import { Button, Dialog, Page, PageSkeleton, QueryError, Text } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useOttoPlan, useUpdateOttoPreferences } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import { AppAlert } from '@/lib/feedback';
import type { OttoNudge, OttoPreferences } from '@/lib/otto-notifications';

type Kind = 'workout' | 'water' | 'nutrition' | 'streak';
const KINDS: { key: Kind; title: string }[] = [
  { key: 'workout', title: 'Treino' },
  { key: 'water', title: 'Água' },
  { key: 'nutrition', title: 'Refeições' },
  { key: 'streak', title: 'Sequência e resumo' },
];
const ICONS: Record<OttoNudge['kind'], LucideIcon> = { workout: Dumbbell, water: Droplet, nutrition: Utensils, streak: Flame, summary: Bell };
const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export default function OttoNotificationsScreen() {
  const Colors = useColors();
  const plan = useOttoPlan();
  const save = useUpdateOttoPreferences();
  const [picking, setPicking] = useState<{ key: 'quiet_start' | 'quiet_end' | 'workout_minutes'; title: string; minutes: number } | null>(null);
  const update = (changes: Partial<OttoPreferences>) =>
    save.mutate(changes, { onError: e => AppAlert.alert('Não foi possível salvar', errorMessage(e)) });

  if (plan.isLoading) return <PageSkeleton title="Configurações de notificações" back />;
  if (plan.error || !plan.data) return <QueryError title="Configurações de notificações" back error={plan.error} onRetry={plan.refetch} />;
  const { preferences: prefs, nudges } = plan.data;
  const learned = plan.data.learned_workout_minutes ?? 18 * 60;
  const busy = save.isPending;

  return <Page clearBar topBar={<BackBar />} contentStyle={SCREEN_COLUMN} refreshing={plan.isRefetching} onRefresh={() => void plan.refetch()}>
    <ScreenHeader title="Configurações" />
    <Text style={{ fontSize: 14, lineHeight: 21, paddingHorizontal: Spacing.two }} color={Colors.inkBody}>
      O Otto olha o seu dia (plano, treinos, água, refeições) e só avisa quando faz diferença. Registrou? O lembrete some.
    </Text>
    <Group>
      <SwitchRow title="Ativar lembretes" value={prefs.enabled} disabled={busy}
        onChange={enabled => update({ enabled })} />
    </Group>
    {prefs.enabled && <>
      <Group title="Sobre o que avisar">
        {KINDS.map(k => <SwitchRow key={k.key} title={k.title} value={prefs[k.key]} disabled={busy}
          onChange={v => update({ [k.key]: v })} />)}
      </Group>
      {prefs.workout && (
        <Group title="Horário do treino">
          <SwitchRow title="Usar meu horário habitual"
            value={prefs.workout_minutes == null} disabled={busy}
            onChange={adaptive => update({ workout_minutes: adaptive ? null : learned })} />
          {prefs.workout_minutes != null && (
            <GroupRow icon={Clock} title="Horário de treino" value={hhmm(prefs.workout_minutes)}
              onPress={() => setPicking({ key: 'workout_minutes', title: 'Horário de treino', minutes: prefs.workout_minutes ?? learned })} />
          )}
        </Group>
      )}
      <Group title="Silêncio">
        <GroupRow icon={Moon} title="Silenciar a partir de" value={hhmm(prefs.quiet_start)}
          onPress={() => setPicking({ key: 'quiet_start', title: 'Silenciar a partir de', minutes: prefs.quiet_start })} />
        <GroupRow icon={Sun} title="Voltar a avisar às" value={hhmm(prefs.quiet_end)}
          onPress={() => setPicking({ key: 'quiet_end', title: 'Voltar a avisar às', minutes: prefs.quiet_end })} />
      </Group>
      <Text muted style={{ fontSize: 12, paddingHorizontal: Spacing.two, marginTop: -Spacing.two }}>Horários de Brasília.</Text>
      <Group title="Ainda hoje">
        {nudges.length === 0 && <GroupRow icon={Bell} title="Nada pendente" />}
        {nudges.map(n => <GroupRow key={n.key} icon={ICONS[n.kind] ?? Bell} title={n.title}
          value={new Date(n.fire_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} />)}
      </Group>
    </>}
    {picking && <TimeSheet title={picking.title} minutes={picking.minutes} onClose={() => setPicking(null)}
      onSave={(minutes) => { update({ [picking.key]: minutes }); setPicking(null); }} />}
  </Page>;
}

/** Hour and minute steppers in a sheet (5-minute steps), like the iPhone's time picker rows. */
function TimeSheet({ title, minutes, onSave, onClose }: { title: string; minutes: number; onSave: (minutes: number) => void; onClose: () => void }) {
  const Colors = useColors();
  const [value, setValue] = useState(minutes);
  const h = Math.floor(value / 60), m = value % 60;
  const set = (hours: number, mins: number) => setValue((((hours + 24) % 24) * 60) + ((mins + 60) % 60));
  const column = (label: string, shown: number, dec: () => void, inc: () => void) => (
    <View style={{ flex: 1, alignItems: 'center', gap: Spacing.two }}>
      <Pressable onPress={inc} accessibilityRole="button" accessibilityLabel={`Aumentar ${label}`} hitSlop={8}
        style={{ width: 56, height: 44, borderRadius: 22, borderWidth: 1, borderColor: Colors.lineStrong, alignItems: 'center', justifyContent: 'center' }}>
        <ChevronUp size={20} color={Colors.volt} />
      </Pressable>
      <Text font="display" style={{ fontSize: 56, lineHeight: 64, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{String(shown).padStart(2, '0')}</Text>
      <Pressable onPress={dec} accessibilityRole="button" accessibilityLabel={`Diminuir ${label}`} hitSlop={8}
        style={{ width: 56, height: 44, borderRadius: 22, borderWidth: 1, borderColor: Colors.lineStrong, alignItems: 'center', justifyContent: 'center' }}>
        <ChevronDown size={20} color={Colors.volt} />
      </Pressable>
      <Text muted style={{ fontSize: 11, fontWeight: '600', letterSpacing: 1.5 }}>{label.toUpperCase()}</Text>
    </View>
  );
  return (
    <Dialog visible sheet title={title} onClose={onClose} footer={<Button size="lg" title="Salvar" onPress={() => onSave(value)} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.four }}>
        {column('Horas', h, () => set(h - 1, m), () => set(h + 1, m))}
        <Text font="display" style={{ fontSize: 56, lineHeight: 64, fontWeight: '700', marginBottom: 28, includeFontPadding: false }}>:</Text>
        {column('Minutos', m, () => set(h, m - 5), () => set(h, m + 5))}
      </View>
    </Dialog>
  );
}
