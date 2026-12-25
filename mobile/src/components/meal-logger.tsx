import { AppAlert } from '@/lib/feedback';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Apple, Camera, Coffee, History, ImagePlus, Info, Lock, MessageSquareText, Minus, Plus, Scale, Soup, SquarePen, Sparkles, Utensils, X, type LucideIcon } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Panel, Ring, Section } from '@/components/cinematic';
import { GroupTitle, Tile, TileRow } from '@/components/grouped';
import { Button, Chip, Dialog, Row, Text, type DialogHandle } from '@/components/ui';
import { displayFontFor, fontFor, Radius, Spacing } from '@/constants/theme';
import { useColors } from '@/providers/theme';
import { useDeleteMeal, useEstimateMeal, useLogMeal, useRecentMeals, useUpdateMeal } from '@/hooks/queries';
import { errorMessage, isPremiumRequired } from '@/lib/api';
import type { LoggedMeal, MealEstimate, MealType } from '@/types/api';
import { usePremium } from '@/hooks/use-premium';
import { openPremiumSheet } from '@/lib/premium-sheet';
import { formatInt, WEEKDAY_SHORT } from '@/lib/workout';

export const MEAL_TYPES: { value: MealType; label: string; short: string }[] = [
  { value: 'breakfast', label: 'Café da manhã', short: 'Café' },
  { value: 'lunch', label: 'Almoço', short: 'Almoço' },
  { value: 'snack', label: 'Lanche', short: 'Lanche' },
  { value: 'dinner', label: 'Jantar', short: 'Jantar' },
];

export const MEAL_ICONS: Record<MealType, { icon: LucideIcon }> = {
  breakfast: { icon: Coffee },
  lunch: { icon: Utensils },
  snack: { icon: Apple },
  dinner: { icon: Soup },
};

/** Four tiles to pick the meal type, like the measurement tiles. */
export function MealTypePicker({ value, onChange }: { value: MealType; onChange: (type: MealType) => void }) {
  return (
    <View accessibilityRole="tablist" style={{ gap: Spacing.two }}>
      <Text variant="label">Tipo de refeição</Text>
      <TileRow>
        {MEAL_TYPES.map((t) => (
          <Tile key={t.value} role="tab" icon={MEAL_ICONS[t.value].icon}
            title={t.short} selected={value === t.value} onPress={() => onChange(t.value)} />
        ))}
      </TileRow>
    </View>
  );
}

/** Meal type that fits the current hour. */
function defaultMealType(): MealType {
  const h = new Date().getHours();
  return h < 10 ? 'breakfast' : h < 15 ? 'lunch' : h < 19 ? 'snack' : 'dinner';
}

const EMPTY: MealEstimate = { name: '', calories: 0, protein: 0, carbs: 0, fats: 0 };
type Stage = 'start' | 'describe' | 'photo' | 'review';

/**
 * "Registrar refeição" (iPhone `MealLoggerSheet` + `MealReviewView`): Foto / Descrever / Manual, recent meals and
 * tips, then a review step with the calorie ring, macros, portion and meal type. With `meal` it opens straight
 * on the review to edit or delete a logged meal.
 */
export function MealLogger({ visible, onClose, meal, manual: startManual = false }: {
  visible: boolean;
  onClose: () => void;
  meal?: LoggedMeal | null;
  /** Open on an empty review (manual entry). */
  manual?: boolean;
}) {
  const Colors = useColors();
  const sheet = useRef<DialogHandle>(null);
  const history = useRecentMeals();
  const estimateMeal = useEstimateMeal();
  const logMeal = useLogMeal();
  const updateMeal = useUpdateMeal();
  const deleteMeal = useDeleteMeal();
  const { locked } = usePremium();
  const editing = !!meal;
  const [stage, setStage] = useState<Stage>(meal || startManual ? 'review' : 'start');
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [premiumBlocked, setPremiumBlocked] = useState(false);
  const [error, setError] = useState('');
  const [loggingId, setLoggingId] = useState<string | null>(null);
  const [fromOtto, setFromOtto] = useState(false);
  const [base, setBase] = useState<MealEstimate>(meal ? { name: meal.name, calories: meal.calories, protein: meal.protein, carbs: meal.carbs, fats: meal.fats } : EMPTY);
  const [portion, setPortion] = useState(1);
  const [type, setType] = useState<MealType>((meal?.meal_type as MealType) ?? defaultMealType());
  /** When it was eaten; null = now (or unchanged, when editing). */
  const [when, setWhen] = useState<Date | null>(null);
  const upsell = useRef(false);
  /** Changes when the card closes, so an estimate still on its way does not reopen the review. */
  const session = useRef(0);

  const close = () => sheet.current?.dismiss();
  // Every opening starts on the three options, even where the card stays mounted.
  const closed = () => {
    onClose();
    if (editing) return;
    session.current += 1;
    setStage(startManual ? 'review' : 'start');
    setText(''); setPhoto(null); setPremiumBlocked(false); setError('');
    setBase(EMPTY); setPortion(1); setFromOtto(false); setType(defaultMealType()); setWhen(null);
  };
  const back = () => {
    Keyboard.dismiss();
    setError(''); setPremiumBlocked(false);
    // An estimate goes back to what was sent to Otto; everything else, to the three options.
    if (stage === 'review' && fromOtto) { setFromOtto(false); setStage(photo ? 'photo' : 'describe'); return; }
    setPhoto(null); setStage('start');
  };
  const afterDismiss = () => {
    if (!upsell.current) return;
    upsell.current = false;
    openPremiumSheet('meal_estimate');
  };

  const recent = (history.data ?? []).slice(0, 8);

  const pick = async (source: 'camera' | 'library') => {
    const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { AppAlert.alert('Permissão necessária', 'Autorize o acesso nas configurações do aparelho.'); return; }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6 };
    const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (!res.canceled && res.assets[0]) { setPhoto(res.assets[0].uri); setStage('photo'); setError(''); setPremiumBlocked(false); }
  };

  const estimate = async () => {
    if (estimateMeal.isPending) return;
    Keyboard.dismiss();
    setError(''); setPremiumBlocked(false);
    if (locked('meal_estimate')) { setPremiumBlocked(true); return; }
    const description = text.trim();
    const asked = session.current;
    try {
      const result = await estimateMeal.mutateAsync({ description, photos: photo ? [photo] : [] });
      if (asked !== session.current) return;
      setBase({ ...result, name: result.name?.trim() || description });
      setPortion(1);
      setFromOtto(true);
      setStage('review');
    } catch (e) {
      if (asked !== session.current) return;
      if (isPremiumRequired(e)) setPremiumBlocked(true);
      else setError(errorMessage(e));
    }
  };

  const manual = () => { setBase({ ...EMPTY, name: text.trim() }); setPortion(1); setFromOtto(false); setStage('review'); };

  const logRecent = async (m: LoggedMeal) => {
    setLoggingId(m.id); setError('');
    try {
      await logMeal.mutateAsync({ name: m.name, calories: m.calories, protein: m.protein, carbs: m.carbs, fats: m.fats, meal_type: defaultMealType() });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      close();
    } catch (e) { setError(errorMessage(e)); }
    finally { setLoggingId(null); }
  };

  const scaled = (k: keyof Omit<MealEstimate, 'name' | 'portion_size'>) => (base[k] as number) * portion;
  const setScaled = (k: keyof Omit<MealEstimate, 'name' | 'portion_size'>, value: number) => setBase((b) => ({ ...b, [k]: Math.max(0, value) / portion }));
  const saving = logMeal.isPending || updateMeal.isPending || deleteMeal.isPending;
  const canSave = !saving && !!base.name.trim();

  const save = async () => {
    if (!canSave) return;
    const entry = {
      name: base.name.trim(), calories: Math.round(scaled('calories')), protein: Math.round(scaled('protein')),
      carbs: Math.round(scaled('carbs')), fats: Math.round(scaled('fats')), meal_type: type,
      ...(when ? { consumed_at: when.toISOString() } : {}),
    };
    try {
      if (meal) await updateMeal.mutateAsync({ id: meal.id, data: entry });
      else await logMeal.mutateAsync(entry);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      close();
    } catch (e) { setError(errorMessage(e)); }
  };

  const remove = () => meal && AppAlert.alert(`Excluir "${base.name}"?`, undefined, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Excluir', style: 'destructive', onPress: async () => {
      try { await deleteMeal.mutateAsync(meal.id); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); close(); }
      catch (e) { setError(errorMessage(e)); }
    } },
  ]);

  const title = stage === 'review' ? (editing ? 'Editar refeição' : 'Revisar refeição') : 'Registrar refeição';
  const ottoButton = (enabled: boolean) => (
    <Button size="lg" icon={Sparkles} title={estimateMeal.isPending ? 'Analisando…' : 'Estimar com o Otto'} onPress={estimate}
      loading={estimateMeal.isPending} disabled={!enabled || estimateMeal.isPending} />
  );

  return (
    <Dialog ref={sheet} sheetSize="registration" visible={visible} onClose={closed} onBack={stage === 'start' || editing || startManual || estimateMeal.isPending || saving ? undefined : back} onDismissed={afterDismiss} title={title}
      footer={stage === 'review' ? <Button size="lg" title={saving ? 'Salvando…' : editing ? 'Salvar' : 'Salvar refeição'} onPress={save} loading={saving} disabled={!canSave} /> : undefined}>
      {stage === 'start' && (
        <>
          <Row style={{ gap: Spacing.three }}>
            <StartTile icon={Camera} label="Foto" onPress={() => void pick('camera')} />
            <StartTile icon={MessageSquareText} label="Descrever" onPress={() => setStage('describe')} />
            <StartTile icon={SquarePen} label="Manual" onPress={manual} />
          </Row>
          <Pressable onPress={() => void pick('library')} accessibilityRole="button" style={{ flexDirection: 'row', gap: 6, alignItems: 'center', alignSelf: 'center', minHeight: 36 }}>
            <ImagePlus size={16} color={Colors.volt} />
            <Text style={{ fontSize: 13, fontWeight: '500' }} color={Colors.volt}>Escolher da galeria</Text>
          </Pressable>
        </>
      )}

      {stage === 'describe' && (
        <Section title="Descreva a refeição">
          <TextInput value={text} onChangeText={setText} placeholder="Ex: arroz, feijão, bife e salada" placeholderTextColor={Colors.inkMuted}
            multiline autoFocus selectionColor={Colors.volt} cursorColor={Colors.volt}
            style={{ minHeight: 84, padding: 12, borderRadius: Radius.sm, borderWidth: 1, borderColor: Colors.lineStrong, backgroundColor: Colors.surface, color: Colors.ink, fontSize: 15, fontFamily: fontFor(400), textAlignVertical: 'top' }} />
          <Row style={{ justifyContent: 'space-between' }}>
            <Pressable onPress={() => void pick('library')} accessibilityRole="button" style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              <ImagePlus size={16} color={Colors.volt} /><Text style={{ fontSize: 13, fontWeight: '500' }} color={Colors.volt}>Adicionar foto</Text>
            </Pressable>
          </Row>
          {ottoButton(!!text.trim())}
        </Section>
      )}

      {stage === 'photo' && photo && (
        <View style={{ gap: 14 }}>
          <View style={{ height: 340, borderRadius: Radius.md, overflow: 'hidden', borderWidth: 1, borderColor: Colors.line }}>
            <Image source={photo} contentFit="cover" style={StyleSheet.absoluteFill} />
            {estimateMeal.isPending ? (
              <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', gap: 12 }]}>
                <ActivityIndicator size="large" color={Colors.volt} />
                <Text font="display" style={{ fontSize: 18, fontWeight: '600' }}>O Otto está analisando…</Text>
              </View>
            ) : (
              <Pressable onPress={() => { setPhoto(null); setStage('start'); }} accessibilityRole="button" accessibilityLabel="Remover foto"
                style={{ position: 'absolute', top: 10, right: 10, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}>
                <X size={14} color="#fff" strokeWidth={3} />
              </Pressable>
            )}
          </View>
          <TextInput value={text} onChangeText={setText} placeholder="Detalhes (opcional)" placeholderTextColor={Colors.inkMuted} editable={!estimateMeal.isPending}
            selectionColor={Colors.volt} cursorColor={Colors.volt}
            style={{ minHeight: 50, paddingHorizontal: 14, borderRadius: Radius.sm, borderWidth: 1, borderColor: Colors.lineStrong, backgroundColor: Colors.surfaceSunken, color: Colors.ink, fontSize: 15, fontFamily: fontFor(400) }} />
          {ottoButton(true)}
        </View>
      )}

      {premiumBlocked && (
        <Panel>
          <Row style={{ gap: Spacing.two, alignItems: 'flex-start' }}>
            <Lock size={16} color={Colors.ink} />
            <Text style={{ flex: 1 }}>A estimativa com o Otto faz parte do FitGen Premium.</Text>
          </Row>
          <Button variant="outline" title="Registrar manualmente" onPress={manual} />
          <Button title="Conhecer o Premium" onPress={() => { upsell.current = true; close(); }} />
        </Panel>
      )}
      {!!error && stage !== 'review' && <Text color={Colors.danger} style={{ fontSize: 12 }}>{error}</Text>}

      {stage !== 'review' && stage !== 'photo' && !estimateMeal.isPending && recent.length > 0 && (
        <View style={{ gap: 10 }}>
          <GroupTitle title="Recentes" />
          <View>
            {recent.map((m, i) => (
              <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderColor: Colors.line }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontSize: 15, fontWeight: '500' }} numberOfLines={1}>{m.name}</Text>
                  <Text muted style={{ fontSize: 11 }}>{formatInt(m.calories)} kcal · P {formatInt(m.protein)} g</Text>
                </View>
                <Pressable onPress={() => void logRecent(m)} disabled={!!loggingId} accessibilityRole="button" accessibilityLabel={`Registrar ${m.name}`}
                  style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: Colors.volt, alignItems: 'center', justifyContent: 'center' }}>
                  {loggingId === m.id ? <ActivityIndicator size="small" color={Colors.volt} /> : <Plus size={15} color={Colors.volt} strokeWidth={1.6} />}
                </Pressable>
              </View>
            ))}
          </View>
        </View>
      )}
      {stage === 'start' && recent.length === 0 && (
        <Section title="Para o Otto acertar">
          {([
            [Camera, 'Fotografe o prato de cima, com boa luz.'],
            [MessageSquareText, 'Conte o que a foto não mostra: óleo, molho, açúcar.'],
            [Scale, 'Revise as porções antes de salvar.'],
            [History, 'Depois, repita refeições com um toque em Recentes.'],
          ] as const).map(([Icon, tip]) => (
            <Row key={tip} style={{ gap: 12, alignItems: 'flex-start' }}><Icon size={18} color={Colors.volt} /><Text style={{ flex: 1, fontSize: 13 }} color={Colors.inkBody}>{tip}</Text></Row>
          ))}
        </Section>
      )}

      {stage === 'review' && (
        <View style={{ gap: Spacing.five }}>
          {photo && <Image source={photo} contentFit="cover" style={{ height: 220, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.line }} />}
          <TextInput value={base.name} onChangeText={(name) => setBase((b) => ({ ...b, name }))} placeholder="O que você comeu?" placeholderTextColor={Colors.inkMuted}
            selectionColor={Colors.volt} cursorColor={Colors.volt}
            style={{ textAlign: 'center', fontSize: 28, fontFamily: displayFontFor(), color: Colors.ink, paddingHorizontal: 8 }} />
          <Panel style={{ alignItems: 'center' }}>
            <Ring progress={scaled('calories') / 800} size={190} width={3}>
              <NumberField value={scaled('calories')} onChange={(v) => setScaled('calories', v)} size={48} center />
              <Text muted style={{ fontSize: 11, fontWeight: '600' }}>kcal</Text>
            </Ring>
          </Panel>
          <Row style={{ gap: 10, alignItems: 'stretch' }}>
            {([['Proteína', 'protein', 50], ['Carbos', 'carbs', 100], ['Gorduras', 'fats', 40]] as const).map(([label, key, ref]) => (
              <View key={key} style={{ flex: 1, gap: 8, paddingVertical: Spacing.two }}>
                <Text muted style={{ fontSize: 10, fontWeight: '600' }}>{label}</Text>
                <Row style={{ alignItems: 'baseline', gap: 2 }}>
                  <NumberField value={scaled(key)} onChange={(v) => setScaled(key, v)} size={24} />
                  <Text font="display" muted style={{ fontSize: 13, fontWeight: '500' }}>g</Text>
                </Row>
                <View style={{ height: 2, backgroundColor: Colors.line, overflow: 'hidden' }}>
                  <View style={{ width: `${Math.min(100, (scaled(key) / ref) * 100)}%`, height: '100%', backgroundColor: Colors.volt }} />
                </View>
              </View>
            ))}
          </Row>
          <Row style={{ paddingVertical: Spacing.three, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: Colors.line }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text font="display" style={{ fontSize: 18, fontWeight: '600' }}>Porção</Text>
              {!!base.portion_size && <Text muted style={{ fontSize: 11 }} numberOfLines={1}>{base.portion_size}</Text>}
            </View>
            <StepButton icon={Minus} label="Diminuir porção" enabled={portion > 0.5} onPress={() => setPortion((p) => Math.max(0.5, p - 0.5))} />
            <Text variant="metric" style={{ fontSize: 22, minWidth: 56, textAlign: 'center' }}>{portion.toLocaleString('pt-BR')}x</Text>
            <StepButton icon={Plus} label="Aumentar porção" enabled={portion < 3} onPress={() => setPortion((p) => Math.min(3, p + 0.5))} />
          </Row>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.two }}>
            {MEAL_TYPES.map((t) => <Chip key={t.value} label={t.label} selected={type === t.value} onPress={() => setType(t.value)} />)}
          </ScrollView>
          <WhenField value={when ?? (meal?.created_at ? new Date(meal.created_at) : null)} onChange={setWhen} />
          {fromOtto && (
            <Row style={{ gap: 6 }}><Info size={14} color={Colors.inkMuted} /><Text muted style={{ fontSize: 12 }}>Inclua óleo, manteiga e molhos</Text></Row>
          )}
          {!!error && <Text color={Colors.danger} style={{ fontSize: 12 }}>{error}</Text>}
          {editing && (
            <Pressable onPress={remove} accessibilityRole="button" style={{ alignSelf: 'center', minHeight: 36, justifyContent: 'center' }}>
              <Text style={{ fontSize: 13, fontWeight: '600' }} color={Colors.danger}>Excluir refeição</Text>
            </Pressable>
          )}
        </View>
      )}
    </Dialog>
  );
}

/** Big outlined choice at the start of a logger (meal: Foto, Descrever, Manual; water: copo, garrafa, outra). */
export function StartTile({ icon: Icon, label, caption, onPress, disabled }: { icon: LucideIcon; label: string; /** Second line ("250 ml"). */ caption?: string; onPress: () => void; disabled?: boolean }) {
  const Colors = useColors();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={caption ? `${label}, ${caption}` : label}
      style={({ pressed }) => ({ flex: 1, height: 112, gap: caption ? 8 : 12, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.lineStrong, backgroundColor: pressed ? Colors.surfaceChip : 'transparent', opacity: disabled ? 0.5 : 1 })}>
      <Icon size={28} color={Colors.volt} strokeWidth={1.6} />
      <View style={{ alignItems: 'center', gap: 2 }}>
        <Text font="display" style={{ fontSize: 15, fontWeight: '600' }} numberOfLines={1}>{label}</Text>
        {caption ? <Text muted style={{ fontSize: 13, lineHeight: 18 }} numberOfLines={1}>{caption}</Text> : null}
      </View>
    </Pressable>
  );
}

function StepButton({ icon: Icon, label, enabled, onPress }: { icon: LucideIcon; label: string; enabled: boolean; onPress: () => void }) {
  const Colors = useColors();
  return (
    <Pressable onPress={onPress} disabled={!enabled} accessibilityRole="button" accessibilityLabel={label}
      style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: enabled ? Colors.volt : Colors.lineStrong, alignItems: 'center', justifyContent: 'center' }}>
      <Icon size={16} color={enabled ? Colors.volt : Colors.inkMuted} strokeWidth={1.6} />
    </Pressable>
  );
}

const DAY_MS = 864e5;
const TIME_STEP_MS = 15 * 60_000;

/** Day (up to a week back) and time of the meal. Never in the future. */
function WhenField({ value, onChange }: { value: Date | null; onChange: (when: Date) => void }) {
  const [now] = useState(() => new Date());
  const shown = value ?? now;
  const days = Array.from({ length: 7 }, (_, i) => new Date(now.getTime() - i * DAY_MS));
  const pick = (next: Date) => onChange(next > now ? now : next);
  const onDay = (day: Date) => pick(new Date(day.getFullYear(), day.getMonth(), day.getDate(), shown.getHours(), shown.getMinutes()));
  const later = new Date(shown.getTime() + TIME_STEP_MS);
  return (
    <View style={{ gap: Spacing.three }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.two }}>
        {days.map((day, i) => (
          <Chip key={day.toDateString()} label={i === 0 ? 'Hoje' : i === 1 ? 'Ontem' : `${WEEKDAY_SHORT[day.getDay()]} ${day.getDate()}`}
            selected={day.toDateString() === shown.toDateString()} onPress={() => onDay(day)} />
        ))}
      </ScrollView>
      <Row>
        <Text font="display" style={{ flex: 1, fontSize: 18, fontWeight: '600' }}>Horário</Text>
        <StepButton icon={Minus} label="15 minutos antes" enabled onPress={() => pick(new Date(shown.getTime() - TIME_STEP_MS))} />
        <Text variant="metric" style={{ fontSize: 22, minWidth: 76, textAlign: 'center' }}>{shown.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</Text>
        <StepButton icon={Plus} label="15 minutos depois" enabled={later <= now} onPress={() => pick(later)} />
      </Row>
    </View>
  );
}

/** Big Oswald number that turns into a field on tap (the iPhone review's editable values). */
function NumberField({ value, onChange, size, center }: { value: number; onChange: (v: number) => void; size: number; center?: boolean }) {
  const Colors = useColors();
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <TextInput
      value={draft ?? String(Math.round(value))}
      onFocus={() => setDraft(String(Math.round(value)))}
      // Kept as it is typed: "Salvar" can be tapped with the keyboard still open.
      onChangeText={(text) => { setDraft(text); const n = Number(text.replace(',', '.')); if (Number.isFinite(n)) onChange(n); }}
      onBlur={() => setDraft(null)}
      keyboardType="number-pad"
      selectionColor={Colors.volt}
      cursorColor={Colors.volt}
      style={{ fontFamily: displayFontFor(size), fontSize: size, color: Colors.ink, padding: 0, minWidth: 24, textAlign: center ? 'center' : 'left', fontVariant: ['tabular-nums'] }}
    />
  );
}
