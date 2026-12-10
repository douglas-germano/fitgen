import { Bell, Droplet, Dumbbell, Flame, Moon, Send, Utensils, type LucideIcon } from 'lucide-react-native';
import { SwitchRow } from '@/components/community';
import { ScreenHeader } from '@/components/cinematic';
import { BackBar, Group, GroupRow, SCREEN_COLUMN } from '@/components/grouped';
import { useColors } from '@/providers/theme';
import { Button, Page, PageSkeleton, QueryError, Text } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useOttoPlan, useSendTestPush, useUpdateOttoPreferences } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import { AppAlert } from '@/lib/feedback';
import type { OttoNudge, OttoPreferences } from '@/lib/otto-notifications';

type Kind = 'workout' | 'water' | 'nutrition' | 'streak';
const KINDS: { key: Kind; title: string; caption: string }[] = [
  { key: 'workout', title: 'Treino', caption: 'Nos dias do seu plano, no horário em que você costuma treinar.' },
  { key: 'water', title: 'Água', caption: 'Só quando você estiver abaixo do ritmo para a meta.' },
  { key: 'nutrition', title: 'Refeições', caption: 'Almoço esquecido, dia quase sem registros, proteína baixa.' },
  { key: 'streak', title: 'Sequência e resumo', caption: 'Quando a sequência está em risco e o resumo de domingo.' },
];
const ICONS: Record<OttoNudge['kind'], LucideIcon> = { workout: Dumbbell, water: Droplet, nutrition: Utensils, streak: Flame, summary: Bell };
const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export default function OttoNotificationsScreen() {
  const Colors = useColors();
  const plan = useOttoPlan();
  const save = useUpdateOttoPreferences();
  const test = useSendTestPush();
  const update = (changes: Partial<OttoPreferences>) =>
    save.mutate(changes, { onError: e => AppAlert.alert('Não foi possível salvar', errorMessage(e)) });
  const sendTest = () => test.mutate(undefined, {
    onSuccess: r => {
      const ok = r.devices.filter(d => d.success).length;
      AppAlert.alert(ok ? 'Enviada' : 'Push indisponível',
        ok ? `Notificação de teste enviada para ${ok} aparelho${ok > 1 ? 's' : ''}.`
          : 'O servidor ainda não consegue enviar push para este aparelho. Os lembretes do Otto continuam chegando como notificações locais.');
    },
    onError: e => AppAlert.alert('Não foi possível enviar', errorMessage(e)),
  });

  if (plan.isLoading) return <PageSkeleton title="Configurações de notificações" back />;
  if (plan.error || !plan.data) return <QueryError title="Configurações de notificações" back error={plan.error} onRetry={plan.refetch} />;
  const { preferences: prefs, nudges, delivery } = plan.data;
  const busy = save.isPending;

  return <Page topBar={<BackBar />} contentStyle={SCREEN_COLUMN} refreshing={plan.isRefetching} onRefresh={() => void plan.refetch()}>
    <ScreenHeader title="Configurações" eyebrow="Lembretes do Otto" />
    <Text style={{ fontSize: 14, lineHeight: 21, paddingHorizontal: Spacing.two }} color={Colors.inkBody}>
      O Otto olha o seu dia (plano, treinos, água, refeições) e só avisa quando faz diferença. Registrou? O lembrete some.
    </Text>
    <Group>
      <SwitchRow title="Ativar lembretes" caption="No máximo 6 por dia, com intervalo entre eles." value={prefs.enabled} disabled={busy}
        onChange={enabled => update({ enabled })} />
    </Group>
    {prefs.enabled && <>
      <Group title="Sobre o que avisar">
        {KINDS.map(k => <SwitchRow key={k.key} title={k.title} caption={k.caption} value={prefs[k.key]} disabled={busy}
          onChange={v => update({ [k.key]: v })} />)}
      </Group>
      <Group title="Silêncio">
        <GroupRow icon={Moon} title="Sem notificações" value={`${hhmm(prefs.quiet_start)} às ${hhmm(prefs.quiet_end)}`} />
      </Group>
      <Group title="Ainda hoje">
        {nudges.length === 0 && <GroupRow icon={Bell} title="Nada pendente" caption="Tudo em dia por enquanto." />}
        {nudges.map(n => <GroupRow key={n.key} icon={ICONS[n.kind] ?? Bell} title={n.title} caption={n.reason} captionLines={3}
          value={new Date(n.fire_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} />)}
      </Group>
      <Text muted style={{ fontSize: 13, paddingHorizontal: Spacing.two }}>
        {delivery === 'push'
          ? 'Entregues por push: chegam mesmo com o app fechado.'
          : 'Agendadas neste aparelho e atualizadas sempre que você abre o app.'}
      </Text>
      <Button title="Enviar notificação de teste" variant="outline" icon={Send} loading={test.isPending} onPress={sendTest} />
    </>}
  </Page>;
}
