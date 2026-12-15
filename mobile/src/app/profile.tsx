import { AppAlert } from '@/lib/feedback';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { Award, BadgeCheck, Bell, Camera, CircleHelp, Dumbbell, Footprints, HeartPulse, Image as ImageIcon, KeyRound, Mail, MessagesSquare, ShieldCheck, SunMoon, Target, Trash2, User, Users } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Platform, Pressable, TextInput, View } from 'react-native';

import { Avatar, Button, Dialog, Input, ListItem, Page, PageSkeleton, QueryError, Row, Text, TopBar } from '@/components/ui';
import { Tag } from '@/components/cinematic';
import { fontFor, Radius, Spacing } from '@/constants/theme';
import { useAppTheme, useColors } from '@/providers/theme';
import { ChoiceField } from '@/components/choice-field';
import type { ThemePreference } from '@/constants/theme';
import { uploadableFile } from '@/lib/upload';
import type { Profile } from '@/types/api';
import { useConnectHealth, useGamificationProgress, useHealthEnabled, useProfile } from '@/hooks/queries';
import { healthProviderName, healthUnavailableReason, isHealthAvailable } from '@/lib/health';
import { useHealthSync } from '@/hooks/use-health-sync';
import { api, errorMessage } from '@/lib/api';
import { passwordError } from '@/lib/forms';
import { ProfileGroup, ProfileRow } from '@/components/profile-overview';
import { Group, SectionLabel } from '@/components/grouped';
import { useAuth } from '@/providers/auth';
import { planSummary } from '@/lib/plan';
const THEME_LABEL: Record<ThemePreference, string> = { light: 'Claro', dark: 'Escuro', system: 'Sistema' };

export default function ProfileScreen() {
  const Colors = useColors();
  const { signOut } = useAuth();
  const { data: profile, isLoading, error, refetch, isRefetching } = useProfile();
  const plan = planSummary(profile);
  const qc = useQueryClient();
  const progress = useGamificationProgress();
  const [nameOpen, setNameOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const { preference, setPreference } = useAppTheme();
  const web = Platform.OS === 'web';
  const native = Platform.OS === 'ios' || Platform.OS === 'android';

  if (isLoading) return <PageSkeleton title="Perfil" back tab={false} />;
  if (error) return <QueryError title="Perfil" back error={error} onRetry={refetch} />;

  const changePhoto = async (source: 'camera' | 'library' = 'library') => {
    if (uploading) return;
    setUploading(true);
    try {
      if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return;
      const result = await (source === 'camera' ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync)({
        mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.7,
        // iOS: hand over a JPEG instead of the original HEIC.
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      if (result.canceled || !result.assets[0]) return;
      const image = result.assets[0];
      const form = new FormData();
      // The server identifies the format from the bytes, not the file name.
      form.append('file', await uploadableFile(image.uri));
      const saved = await api<{ profile_picture: string }>('/profile/image', { method: 'POST', body: form });
      qc.setQueryData<Profile>(['profile'], old => old && { ...old, profile_picture: saved.profile_picture });
      void qc.invalidateQueries({ queryKey: ['profile'] });
    } catch (error) { AppAlert.alert('Erro ao atualizar foto', errorMessage(error)); }
    finally { setUploading(false); }
  };

  const level = progress.data?.level ?? profile?.level;

  const confirmSignOut = () =>
    AppAlert.alert('Sair da Conta', 'Deseja encerrar sua sessão atual?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: signOut },
    ]);
  const contactSupport = () =>
    Linking.openURL('mailto:suporte@fitgen.com').catch(() => AppAlert.alert('Contato', 'Envie sua mensagem para suporte@fitgen.com.'));

  const label = (text: string) => <SectionLabel text={text} />;
  const close = () => router.canGoBack() ? router.back() : router.replace('/');

  return (
    // "Conta" (iPhone ProfileView): header, name/goals, health, account, activities, others, sign out.
    <Page tab={false} clearBar topBar={<TopBar title="Conta" showTitle={false}
      action={<Pressable onPress={close} accessibilityRole="button" hitSlop={8}><Text style={{ fontSize: 16, fontWeight: '700' }} color={Colors.volt}>OK</Text></Pressable>} />}
      refreshing={isRefetching} onRefresh={refetch}
      contentStyle={{ width: '100%', maxWidth: 480, alignSelf: 'center', gap: Spacing.five }}>
      <View style={{ alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.two }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Alterar foto" onPress={uploading ? undefined : () => setPhotoOpen(true)}
          style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
          <View style={{ padding: 4, borderRadius: 60, borderWidth: 2, borderColor: Colors.volt }}>
            <Avatar name={profile?.name} uri={profile?.profile_picture} size={92} />
          </View>
          <View style={{ position: 'absolute', right: 0, bottom: 0, width: 30, height: 30, borderRadius: 15, borderWidth: 3, borderColor: Colors.surface, backgroundColor: Colors.volt, alignItems: 'center', justifyContent: 'center' }}>
            <Camera size={13} color={Colors.onVolt} strokeWidth={2.4} />
          </View>
        </Pressable>
        <View style={{ alignItems: 'center', gap: 4 }}>
          <Text font="display" accessibilityRole="header" style={{ fontSize: 26, lineHeight: 32, fontWeight: '700', textTransform: 'uppercase', textAlign: 'center' }} numberOfLines={2}>{profile?.name}</Text>
          <Text muted style={{ fontSize: 13 }} numberOfLines={1}>{profile?.email}</Text>
        </View>
        <Row style={{ gap: Spacing.two, flexWrap: 'wrap', justifyContent: 'center' }}>
          {level ? <Tag text={`Nível ${level}`} accent /> : null}
          <Tag text={plan.premium ? 'Premium' : 'Gratuito'} />
        </Row>
      </View>

      <ProfileGroup>
        <ProfileRow icon={User} title="Alterar nome" onPress={() => setNameOpen(true)} />
        {!web && <ProfileRow icon={Target} title="Objetivos e dados físicos" onPress={() => router.push('/profile-edit')} />}
      </ProfileGroup>

      {native && <ProfileGroup><HealthRow /></ProfileGroup>}

      {label('Conta e preferências')}
      <ProfileGroup nativeID="profile-settings">
        <ProfileRow icon={Mail} title="Email" value={profile?.email} />
        <ProfileRow icon={KeyRound} title="Senha" onPress={() => setPasswordOpen(true)} />
        <ProfileRow icon={Bell} title="Notificações" onPress={() => router.push('/notifications')} />
        <ProfileRow icon={SunMoon} title="Aparência" value={THEME_LABEL[preference]} onPress={() => setThemeOpen(true)} />
        <ProfileRow icon={BadgeCheck} title="Assinatura" value={plan.premium ? 'Premium' : 'Gratuito'} onPress={() => router.push('/paywall')} />
        <ProfileRow icon={Users} title="Indique e ganhe" onPress={() => router.push('./referrals')} />
      </ProfileGroup>

      {label('Atividades')}
      <ProfileGroup>
        <ProfileRow icon={Award} title="Minhas conquistas" onPress={() => router.push('/achievements')} />
        <ProfileRow icon={Dumbbell} title="Minhas atividades" onPress={() => router.push('/workout/history')} />
        <ProfileRow icon={Footprints} title="Atividades ao ar livre" onPress={() => router.push('/outdoor/history')} />
      </ProfileGroup>

      {label('Outros')}
      <ProfileGroup>
        <ProfileRow icon={MessagesSquare} title="Configuração inicial" onPress={() => router.push('/onboarding')} />
        <ProfileRow icon={ShieldCheck} title="Política de privacidade" onPress={() => router.push('/privacy')} />
        <ProfileRow icon={CircleHelp} title="Ajuda" onPress={contactSupport} />
        <ProfileRow icon={Trash2} title="Excluir minha conta" onPress={() => router.push('/delete-account')} />
      </ProfileGroup>

      <View style={{ gap: Spacing.three, alignItems: 'center' }}>
        <Pressable accessibilityRole="button" onPress={confirmSignOut}
          style={({ pressed }) => ({
            alignSelf: 'stretch', minHeight: 52, alignItems: 'center', justifyContent: 'center',
            borderRadius: Radius.md, borderCurve: 'continuous', borderWidth: 1, borderColor: Colors.line,
            backgroundColor: pressed ? Colors.surfaceChip : Colors.surfaceSunken,
          })}>
          <Text style={{ fontSize: 15, fontWeight: '600' }} color={Colors.danger}>Sair da conta</Text>
        </Pressable>
        <Text variant="caption">FitGen {Constants.expoConfig?.version ?? '—'}</Text>
      </View>

      {photoOpen && (
        <Dialog visible sheet title="Foto de perfil" onClose={() => setPhotoOpen(false)}>
          <ListItem icon={Camera} title="Tirar foto" onPress={() => { setPhotoOpen(false); void changePhoto('camera'); }} />
          <ListItem icon={ImageIcon} iconTone="chip" title="Escolher da galeria" onPress={() => { setPhotoOpen(false); void changePhoto('library'); }} />
        </Dialog>
      )}
      {editOpen && (
        <Dialog visible title="Editar perfil" onClose={() => setEditOpen(false)}>
          <ListItem icon={User} title="Alterar nome" caption={profile?.name} arrow onPress={() => { setEditOpen(false); setNameOpen(true); }} />
          <ListItem icon={Camera} title={uploading ? 'Enviando foto…' : 'Alterar foto'} arrow onPress={uploading ? undefined : () => { setEditOpen(false); void changePhoto(); }} />
          {!web && <ListItem icon={Target} title="Objetivos e dados físicos" arrow onPress={() => { setEditOpen(false); router.push('/profile-edit'); }} />}
        </Dialog>
      )}
      {themeOpen && (
        <Dialog visible sheet title="Aparência" description="Em Sistema, o FitGen acompanha o modo claro/escuro do celular." onClose={() => setThemeOpen(false)}>
          <ChoiceField<ThemePreference>
            label="Tema do aplicativo"
            value={preference}
            options={[{ label: 'Claro', value: 'light' }, { label: 'Escuro', value: 'dark' }, { label: 'Sistema', value: 'system' }]}
            onChange={(next) => { void setPreference(next).catch(() => AppAlert.alert('Não foi possível salvar o tema', 'A aparência foi aplicada, mas não pôde ser salva neste dispositivo.')); }}
          />
        </Dialog>
      )}
      {nameOpen && <NameDialog current={profile?.name ?? ''} onClose={() => setNameOpen(false)} />}
      {passwordOpen && <PasswordDialog onClose={() => setPasswordOpen(false)} />}
    </Page>
  );
}

/** Apple Health / Health Connect on/off. Permissions per data type are managed by the OS (iOS Settings > Health, Android Health Connect). */
function HealthRow() {
  const available = isHealthAvailable();
  const provider = healthProviderName();
  const { data: enabled } = useHealthEnabled();
  const profile = useProfile();
  const { account } = useHealthSync(profile.data?.id);
  const connectedToAccount = enabled && account.data !== false;
  const toggle = useConnectHealth();

  const connect = async () => {
    try {
      await toggle.mutateAsync(true);
      AppAlert.alert(`${provider} conectado`, 'Treinos e pesos dos últimos 90 dias serão importados automaticamente para sua conta FitGen. Seus registros feitos no FitGen também serão enviados ao Saúde conforme as permissões.');
    } catch (e) {
      AppAlert.alert(`Não foi possível conectar ao ${provider}`, errorMessage(e));
    }
  };

  const manage = () =>
    AppAlert.alert(provider, Platform.OS === 'android' ? 'Para escolher quais dados o FitGen pode ler e gravar, abra o app Conexão Saúde > Permissões do app > FitGen.' : 'Para escolher quais dados o FitGen pode ler e gravar, abra Ajustes > Saúde > Acesso a Dados > FitGen.', [
      { text: 'Fechar', style: 'cancel' },
      { text: 'Revisar permissões', onPress: connect },
      { text: 'Desconectar', style: 'destructive', onPress: () => { void toggle.mutateAsync(false); } },
    ]);

  return (
    <ProfileRow
      icon={HeartPulse}
      title={provider}
      value={!available ? 'Indisponível' : connectedToAccount ? 'Conectado' : 'Conectar'}
      dot={available && !connectedToAccount}
      onPress={available && !toggle.isPending ? (connectedToAccount ? manage : connect) : !available ? () => AppAlert.alert(provider, healthUnavailableReason()) : undefined}
    />
  );
}

function NameDialog({ current, onClose }: { current: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(current);
  const [loading, setLoading] = useState(false);

  const save = async () => {
    if (!name.trim()) return;
    setLoading(true);
    try {
      await api('/profile/me', { method: 'PUT', body: { name: name.trim() } });
      await queryClient.invalidateQueries({ queryKey: ['profile'] });
      onClose();
    } catch (e) {
      AppAlert.alert('Erro ao atualizar nome.', errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog visible onClose={onClose} title="Alterar Nome" description="Seu nome de exibição no app.">
      <Input label="Novo Nome" value={name} onChangeText={setName} autoFocus />
      <Row style={{ gap: Spacing.three }}>
        <Button title="Salvar" onPress={save} loading={loading} style={{ flex: 1 }} />
      </Row>
    </Dialog>
  );
}

function PasswordDialog({ onClose }: { onClose: () => void }) {
  const [form, setForm] = useState({ old: '', next: '', confirm: '' });
  const [loading, setLoading] = useState(false);
  // Accounts created with Google/Apple have no password yet: they set one without the "current" field.
  const account = useQuery({ queryKey: ['auth-me'], queryFn: () => api<{ has_password: boolean }>('/auth/me') });
  const hasPassword = account.data?.has_password ?? true;

  const save = async () => {
    const validation = passwordError(form.next);
    if ((hasPassword && !form.old) || validation) {
      AppAlert.alert(validation || 'Informe sua senha atual.');
      return;
    }
    if (form.next !== form.confirm) {
      AppAlert.alert('As senhas não coincidem.');
      return;
    }
    setLoading(true);
    try {
      await api('/auth/change-password', {
        method: 'POST',
        recoverSession: false,
        body: { ...(hasPassword ? { old_password: form.old } : {}), new_password: form.next },
      });
      void account.refetch();
      AppAlert.alert(hasPassword ? 'Senha alterada com sucesso!' : 'Senha criada! Agora você também pode entrar com email e senha.');
      onClose();
    } catch (e) {
      AppAlert.alert('Erro ao alterar senha.', errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  const Colors = useColors();
  const secure = (value: string, onChangeText: (v: string) => void, placeholder: string, contentType: 'password' | 'newPassword') => (
    <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={Colors.inkMuted} secureTextEntry
      autoCapitalize="none" autoCorrect={false} textContentType={contentType} selectionColor={Colors.volt} cursorColor={Colors.volt}
      style={{ minHeight: 52, paddingHorizontal: Spacing.four, color: Colors.ink, fontSize: 15, fontFamily: fontFor(400) }} />
  );
  return (
    // iPhone PasswordView: a grouped list of secure fields with the rule as a footer.
    <Dialog visible sheet onClose={onClose} title={hasPassword ? 'Alterar senha' : 'Criar senha'}
      footer={<Button size="lg" title="Salvar" onPress={save} loading={loading} />}>
      <Group>
        {hasPassword ? secure(form.old, (old) => setForm({ ...form, old }), 'Senha atual', 'password') : null}
        {secure(form.next, (next) => setForm({ ...form, next }), 'Nova senha', 'newPassword')}
        {secure(form.confirm, (confirm) => setForm({ ...form, confirm }), 'Confirmar nova senha', 'newPassword')}
      </Group>
      <Text muted style={{ fontSize: 12, paddingHorizontal: Spacing.four }}>
        {hasPassword ? 'Use pelo menos 8 caracteres, com maiúscula, minúscula e número.' : 'Você entra com Google ou Apple. Crie uma senha para também entrar com email.'}
      </Text>
    </Dialog>
  );
}