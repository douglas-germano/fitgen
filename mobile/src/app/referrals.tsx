import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Briefcase, Check, ChevronRight, Copy, Gift, Share2 } from 'lucide-react-native';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, Share, View } from 'react-native';

import { Panel, Ring, StepNumber } from '@/components/cinematic';
import { SCREEN_COLUMN } from '@/components/grouped';
import { Button, Page, PageSkeleton, QueryError, Row, Text, TopBar } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { AppAlert } from '@/lib/feedback';
import { useColors } from '@/providers/theme';

type Program = { code: string; enabled: boolean; signups: number; qualified: number };
type Friends = Program & { progress: number; earned_days: number; starts_at: string | null; ends_at: string | null };
type Partner = Program & {
  pages: number;
  commissions: { id: string; amount: string; currency: string; status: string }[];
};

const STATUS: Record<string, string> = {
  pending: 'Estimativa pendente de conferência', approved: 'Aprovada', paid: 'Paga', void: 'Anulada', reversed: 'Estornada',
};

const link = (code: string) => `https://web.fitgen.pro/register?ref=${code}`;
const share = (message: string) => Share.share({ message }).catch(() => AppAlert.alert('Não foi possível compartilhar'));

/** "Indicações" (iPhone `ReferralsView`): reward card with code and invite, how it works, numbers, partner program. */
export default function ReferralsScreen() {
  const Colors = useColors();
  const [page, setPage] = useState(1);
  const [copied, setCopied] = useState(false);
  const [partnerOpen, setPartnerOpen] = useState(false);
  const [now] = useState(() => Date.now());
  const friends = useQuery({ queryKey: ['referrals', 'friends'], queryFn: () => api<Friends>('/referrals/friends', { method: 'POST' }) });
  const partner = useQuery({
    queryKey: ['referrals', 'partner', page],
    queryFn: async () => {
      try { return await api<Partner>(`/referrals/partner?page=${page}`); }
      catch (failure) { if ((failure as { status?: number }).status === 404) return null; throw failure; }
    },
  });

  if (friends.isLoading) return <PageSkeleton title="Indicações" back tab={false} />;
  if (friends.error || !friends.data) return <QueryError title="Indicações" back error={friends.error} onRetry={friends.refetch} />;
  const p = friends.data;
  const progress = Math.min(Math.max(p.progress ?? 0, 0), 3);
  const ends = p.ends_at ? new Date(p.ends_at) : null;

  const copy = async () => {
    await Clipboard.setStringAsync(p.code);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Page topBar={<TopBar title="Indicações" back />} refreshing={friends.isRefetching} onRefresh={() => { void friends.refetch(); void partner.refetch(); }}
      contentStyle={{ ...SCREEN_COLUMN, gap: Spacing.three }}>
      <Panel style={{ borderColor: `${Colors.volt}8c`, gap: 14 }}>
        <Row style={{ gap: 12 }}>
          <View style={{ width: 52, height: 52, borderRadius: 26, borderWidth: 1, borderColor: Colors.lineStrong, alignItems: 'center', justifyContent: 'center' }}>
            <Gift size={22} color={Colors.volt} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text font="display" style={{ fontSize: 20, lineHeight: 25, fontWeight: '700' }} numberOfLines={2}>Ganhe 30 dias de Premium</Text>
            <Text muted style={{ fontSize: 13 }} numberOfLines={1}>A cada 3 amigos que assinarem</Text>
          </View>
          <Ring progress={progress / 3} size={64} width={7}>
            <Text variant="metric" style={{ fontSize: 15, lineHeight: 18 }}>{progress}/3</Text>
          </Ring>
        </Row>
        <View style={{ flexDirection: 'row', alignItems: 'center', height: 48, paddingLeft: 18, paddingRight: 6, borderRadius: 24, borderWidth: 1, borderColor: Colors.lineStrong, backgroundColor: Colors.surface }}>
          <Text font="display" selectable style={{ flex: 1, fontSize: 22, fontWeight: '600', letterSpacing: 2 }} numberOfLines={1} adjustsFontSizeToFit
            accessibilityLabel={`Seu código: ${p.code}`}>{p.code}</Text>
          <Pressable onPress={() => void copy()} accessibilityRole="button" accessibilityLabel={copied ? 'Código copiado' : 'Copiar código'}
            style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
            {copied ? <Check size={16} color={Colors.volt} strokeWidth={2.6} /> : <Copy size={16} color={Colors.ink} />}
          </Pressable>
        </View>
        <Button size="lg" icon={Share2} title="Convidar amigos" style={{ borderRadius: 999 }}
          onPress={() => void share(`Use o código ${p.code} para entrar no FitGen. ${link(p.code)}`)} />
      </Panel>

      <Panel>
        <Text muted style={{ fontSize: 11, fontWeight: '600', letterSpacing: 1.5 }}>COMO FUNCIONA</Text>
        <Row style={{ alignItems: 'flex-start', gap: Spacing.two }}>
          {['Envie o convite', 'Amigo assina', '+30 dias para você'].map((caption, i) => (
            <View key={caption} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
              <StepNumber number={i + 1} />
              <Text muted style={{ fontSize: 12, textAlign: 'center' }}>{caption}</Text>
            </View>
          ))}
        </Row>
      </Panel>

      <Panel>
        <Row>
          {[[p.signups ?? 0, 'Cadastros'], [p.qualified ?? 0, 'Assinantes'], [p.earned_days ?? 0, 'Dias ganhos']].map(([value, label], i) => (
            <View key={label as string} style={{ flex: 1, alignItems: 'center', gap: 2, borderLeftWidth: i ? 1 : 0, borderColor: Colors.line }}>
              <Text variant="metric" style={{ fontSize: 22, lineHeight: 28 }}>{value}</Text>
              <Text muted style={{ fontSize: 11 }} numberOfLines={1}>{label}</Text>
            </View>
          ))}
        </Row>
        {ends && ends.getTime() > now && (
          <Text muted style={{ fontSize: 12, textAlign: 'center' }}>Bônus disponível até {ends.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })}.</Text>
        )}
      </Panel>

      {partner.data && (
        <Panel>
          <Row style={{ gap: 12 }}>
            <Pressable onPress={() => setPartnerOpen((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: partnerOpen }}
              style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: Colors.lineStrong, alignItems: 'center', justifyContent: 'center' }}>
                <Briefcase size={16} color={Colors.volt} />
              </View>
              <View style={{ flex: 1, gap: 1 }}>
                <Text style={{ fontSize: 13, fontWeight: '600' }}>FitGen Parceiros</Text>
                <Text muted style={{ fontSize: 11 }} numberOfLines={1}>30% de cada pagamento indicado</Text>
              </View>
              <ChevronRight size={14} color={Colors.inkMuted} style={{ transform: [{ rotate: partnerOpen ? '90deg' : '0deg' }] }} />
            </Pressable>
            {partner.data.enabled && (
              <Pressable onPress={() => void share(`Use o código ${partner.data!.code} para entrar no FitGen. https://fitgen.pro/assinar?ref=${partner.data!.code}`)}
                accessibilityRole="button" accessibilityLabel="Compartilhar convite de parceiro"
                style={{ width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: Colors.lineStrong, alignItems: 'center', justifyContent: 'center' }}>
                <Share2 size={15} color={Colors.ink} />
              </Pressable>
            )}
          </Row>
          {partnerOpen && (
            <View style={{ gap: 10 }}>
              {partner.data.enabled
                ? <Text font="display" selectable color={Colors.volt} style={{ fontSize: 15, fontWeight: '600', letterSpacing: 1.5 }}>{partner.data.code}</Text>
                : <Text muted style={{ fontSize: 12 }}>Convite desativado.</Text>}
              <Text style={{ fontSize: 12 }}>{partner.data.signups} cadastros · {partner.data.qualified} assinantes com pagamento</Text>
              {partner.data.commissions.map((row) => (
                <Row key={row.id} style={{ justifyContent: 'space-between' }}>
                  <Text style={{ fontSize: 13, fontWeight: '600' }}>{Number(row.amount).toLocaleString('pt-BR', { style: 'currency', currency: row.currency || 'BRL' })}</Text>
                  <Text muted style={{ fontSize: 11, textAlign: 'right', flexShrink: 1 }}>{STATUS[row.status] ?? row.status}</Text>
                </Row>
              ))}
              {partner.data.pages > 1 && (
                <Row style={{ justifyContent: 'space-between' }}>
                  <Pressable disabled={page <= 1} onPress={() => setPage(page - 1)} hitSlop={8}><Text color={page <= 1 ? Colors.inkMuted : Colors.volt}>Anterior</Text></Pressable>
                  <Text muted style={{ fontSize: 11 }}>{page} de {partner.data.pages}</Text>
                  <Pressable disabled={page >= partner.data.pages} onPress={() => setPage(page + 1)} hitSlop={8}><Text color={page >= partner.data.pages ? Colors.inkMuted : Colors.volt}>Próxima</Text></Pressable>
                </Row>
              )}
            </View>
          )}
        </Panel>
      )}
    </Page>
  );
}

