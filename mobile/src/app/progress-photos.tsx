import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { ArrowLeftRight, Camera, ChevronDown, Image as ImageIcon, Lock, MoveHorizontal, PersonStanding, Plus, Sun, Trash2, X } from 'lucide-react-native';
import { useState } from 'react';
import { Modal, PanResponder, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionMenu } from '@/components/action-menu';
import { Panel } from '@/components/cinematic';
import { PhotoStory } from '@/components/editorial';
import { SCREEN_COLUMN } from '@/components/grouped';
import { Button, Chips, Dialog, HeaderButton, IconButton, ListItem, Page, PageSkeleton, QueryError, Row, Text, TopBar, LargeTitle } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { POSES, useDeleteProgressPhoto, useProgressPhotos, useUploadProgressPhoto, type Pose, type ProgressPhoto } from '@/hooks/progress';
import { errorMessage } from '@/lib/api';
import { AppAlert } from '@/lib/feedback';
import { formatDayMonth } from '@/lib/workout';
import { useColors } from '@/providers/theme';

const poseLabel = (pose: Pose) => POSES.find((p) => p.value === pose)?.label ?? pose;

/** "Fotos de progresso" (iPhone `ProgressPhotosView`): pose tabs, before/now slider, photos by month. */
/** The address is signed again on every answer; the id keeps the photo already downloaded. */
const photoSource = (photo: { id: string; url: string | null }) => photo.url ? { uri: photo.url, cacheKey: `progress-${photo.id}` } : undefined;

export default function ProgressPhotosScreen() {
  const Colors = useColors();
  const photos = useProgressPhotos();
  const upload = useUploadProgressPhoto();
  const remove = useDeleteProgressPhoto();
  const [pose, setPose] = useState<Pose>('front');
  const [beforeId, setBeforeId] = useState<string | null>(null);
  const [nowId, setNowId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [picking, setPicking] = useState<'before' | 'now' | null>(null);
  const [viewing, setViewing] = useState<ProgressPhoto | null>(null);

  if (photos.isLoading) return <PageSkeleton title="Fotos de progresso" back tab={false} />;
  if (photos.error) return <QueryError title="Fotos de progresso" back error={photos.error} onRetry={photos.refetch} />;

  const all = photos.data ?? [];
  // Photos of the selected pose, oldest first.
  const ofPose = all.filter((p) => p.pose === pose).sort((a, b) => a.taken_at.localeCompare(b.taken_at));
  const before = ofPose.find((p) => p.id === beforeId) ?? ofPose[0];
  const now = ofPose.find((p) => p.id === nowId) ?? ofPose.at(-1);

  const pick = async (source: 'camera' | 'library') => {
    try {
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7 };
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) { AppAlert.alert('Câmera', 'Permita o acesso à câmera para tirar a foto.'); return; }
      }
      const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (!result.canceled && result.assets[0]) setPending(result.assets[0].uri);
    } catch (e) {
      AppAlert.alert('Não foi possível abrir as fotos', errorMessage(e));
    }
  };

  const send = (target: Pose) => {
    const uri = pending;
    setPending(null);
    if (!uri) return;
    upload.mutate({ uri, pose: target }, {
      onSuccess: () => { setPose(target); setBeforeId(null); setNowId(null); },
      onError: (e) => AppAlert.alert('Não foi possível enviar a foto', errorMessage(e)),
    });
  };

  const del = (photo: ProgressPhoto) => AppAlert.alert('Excluir esta foto?', undefined, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Excluir', style: 'destructive', onPress: () => remove.mutate(photo.id, {
      onSuccess: () => setViewing(null),
      onError: (e) => AppAlert.alert('Não foi possível excluir', errorMessage(e)),
    }) },
  ]);

  // Newest month first.
  const months = new Map<string, ProgressPhoto[]>();
  for (const p of [...ofPose].reverse()) {
    const at = new Date(p.taken_at);
    const key = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}`;
    months.set(key, [...(months.get(key) ?? []), p]);
  }

  return (
    <View style={{ flex: 1 }}>
      <Page tab={false}
        topBar={<TopBar back action={<HeaderButton icon={Plus} label="Adicionar foto" onPress={upload.isPending ? undefined : () => setAddOpen(true)} />} />}
        refreshing={photos.isRefetching} onRefresh={photos.refetch}
        contentStyle={{ ...SCREEN_COLUMN, gap: Spacing.four }}>
        <LargeTitle title="Fotos de progresso" />
        <Chips options={POSES} value={pose} onChange={(p) => { setPose(p); setBeforeId(null); setNowId(null); }} />

        {all.length === 0 ? (
          <View style={{ gap: 18 }}>
            <PhotoStory title="Sua evolução" meta="Compare o antes e o agora na mesma pose. Só você vê." cover="costas" style={{ height: 380 }} />
            <Button size="lg" title="Tirar primeira foto" onPress={() => void pick('camera')} />
            <Panel>
              {[
                [PersonStanding, 'Use sempre a mesma pose'],
                [Sun, 'Mantenha a mesma luz'],
                [MoveHorizontal, 'Fique na mesma distância da câmera'],
                [Lock, 'Suas fotos são privadas, só você vê'],
              ].map(([Icon, text]) => {
                const I = Icon as typeof Sun;
                return <Row key={text as string} style={{ gap: Spacing.three }}><I size={18} color={Colors.volt} /><Text muted style={{ flex: 1, fontSize: 13 }}>{text as string}</Text></Row>;
              })}
            </Panel>
          </View>
        ) : (
          <>
            {before && now && ofPose.length >= 2 ? (
              <View style={{ gap: 10 }}>
                <ComparisonSlider before={before} now={now} />
                <Row style={{ gap: Spacing.two }}>
                  {(['before', 'now'] as const).map((which) => {
                    const sel = which === 'before' ? before : now;
                    return (
                      <Pressable key={which} onPress={() => setPicking(which)} accessibilityRole="button"
                        style={{ flex: 1, minHeight: 36, flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.lineStrong, backgroundColor: Colors.surfaceSunken }}>
                        <Text style={{ fontSize: 12, fontWeight: '600' }}>{which === 'before' ? 'Antes' : 'Agora'}: {formatDayMonth(sel.taken_at, false)}</Text>
                        <ChevronDown size={12} color={Colors.ink} />
                      </Pressable>
                    );
                  })}
                </Row>
              </View>
            ) : (
              <Panel style={{ flexDirection: 'row', alignItems: 'center' }}>
                <ArrowLeftRight size={18} color={Colors.inkMuted} />
                <Text muted style={{ flex: 1, fontSize: 13 }}>Tire outra foto de {poseLabel(pose).toLowerCase()} para comparar</Text>
              </Panel>
            )}

            {[...months.entries()].map(([key, items]) => (
              <View key={key} style={{ gap: Spacing.three }}>
                <Text font="display" style={{ fontSize: 18, lineHeight: 24, fontWeight: '600' }}>
                  {new Date(`${key}-15T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
                  {items.map((p) => (
                    <Pressable key={p.id} onPress={() => setViewing(p)} accessibilityRole="button" accessibilityLabel={`Foto de ${formatDayMonth(p.taken_at, false)}`}
                      style={{ width: '31.5%', aspectRatio: 3 / 4, borderRadius: Radius.sm, overflow: 'hidden', backgroundColor: Colors.surfaceChip }}>
                      <Image source={photoSource(p)} contentFit="cover" style={StyleSheet.absoluteFill} />
                    </Pressable>
                  ))}
                </View>
              </View>
            ))}
          </>
        )}
      </Page>

      {upload.isPending && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <Panel style={{ alignItems: 'center' }}><Text style={{ fontSize: 12, fontWeight: '600' }}>Enviando…</Text></Panel>
        </View>
      )}

      <ActionMenu visible={addOpen} title="Adicionar foto" onClose={() => setAddOpen(false)} items={[
        { key: 'camera', icon: Camera, title: 'Tirar foto', onPress: () => void pick('camera') },
        { key: 'library', icon: ImageIcon, title: 'Escolher da galeria', onPress: () => void pick('library') },
      ]} />
      {pending && (
        <Dialog visible title="Qual é a pose desta foto?" onClose={() => setPending(null)}>
          {[pose, ...POSES.map((p) => p.value).filter((p) => p !== pose)].map((p) => (
            <ListItem key={p} icon={PersonStanding} iconTone={p === pose ? 'volt' : 'chip'} title={poseLabel(p)} onPress={() => send(p)} />
          ))}
        </Dialog>
      )}
      {picking && (
        <Dialog visible title={picking === 'before' ? 'Antes' : 'Agora'} onClose={() => setPicking(null)}>
          {[...ofPose].reverse().map((p) => (
            <ListItem key={p.id} title={formatDayMonth(p.taken_at)} onPress={() => { if (picking === 'before') setBeforeId(p.id); else setNowId(p.id); setPicking(null); }}
              leading={<Image source={photoSource(p)} contentFit="cover" style={{ width: 36, height: 48, borderRadius: 6 }} />} />
          ))}
        </Dialog>
      )}
      {viewing && <PhotoViewer photo={viewing} onClose={() => setViewing(null)} onDelete={() => del(viewing)} />}
    </View>
  );
}

/** "Antes" (left) and "Agora" (right) in one 3:4 frame with a draggable divider. */
function ComparisonSlider({ before, now }: { before: ProgressPhoto; now: ProgressPhoto }) {
  const Colors = useColors();
  const [width, setWidth] = useState(0);
  const [split, setSplit] = useState(0.5);
  const responder = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => width && setSplit(Math.min(1, Math.max(0, e.nativeEvent.locationX / width))),
    onPanResponderMove: (e) => width && setSplit(Math.min(1, Math.max(0, e.nativeEvent.locationX / width))),
  });
  const x = width * split;
  const label = (title: string, p: ProgressPhoto) => (
    <View style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: Radius.sm, borderWidth: 1, borderColor: Colors.volt, backgroundColor: Colors.badgeBg }}>
      <Text style={{ fontSize: 10, fontWeight: '600' }} color={Colors.onBadge}>{title} · {formatDayMonth(p.taken_at, false)}</Text>
    </View>
  );
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} {...responder.panHandlers} accessible accessibilityLabel="Comparação antes e agora"
      style={{ width: '100%', maxWidth: 520, alignSelf: 'center', aspectRatio: 3 / 4, borderRadius: Radius.md, overflow: 'hidden', backgroundColor: Colors.surfaceSunken }}>
      <Image source={photoSource(now)} contentFit="cover" style={StyleSheet.absoluteFill} />
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: x, overflow: 'hidden' }}>
        <Image source={photoSource(before)} contentFit="cover" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width }} />
      </View>
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: x - 1, width: 2, backgroundColor: Colors.volt }} />
      <View pointerEvents="none" style={{ position: 'absolute', top: '50%', marginTop: -18, left: x - 18, width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.volt, alignItems: 'center', justifyContent: 'center' }}>
        <ArrowLeftRight size={14} color={Colors.onVolt} strokeWidth={1.6} />
      </View>
      <View pointerEvents="none" style={{ position: 'absolute', left: 10, right: 10, bottom: 10, flexDirection: 'row', justifyContent: 'space-between' }}>
        {label('Antes', before)}
        {label('Agora', now)}
      </View>
    </View>
  );
}

/** Full-screen photo with its date and a delete action. */
function PhotoViewer({ photo, onClose, onDelete }: { photo: ProgressPhoto; onClose: () => void; onDelete: () => void }) {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  // The whole photo fits the screen, on a tablet lying down too.
  const width = window.width > 600 ? Math.min(window.width, window.height * 3 / 4) : window.width;
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <ScrollView maximumZoomScale={3} minimumZoomScale={1} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
          <Image source={photoSource(photo)} contentFit="contain" style={{ width, aspectRatio: 3 / 4, alignSelf: 'center' }} />
        </ScrollView>
        <Row style={{ position: 'absolute', top: insets.top + Spacing.three, left: Spacing.five, right: Spacing.five, justifyContent: 'space-between' }}>
          <IconButton icon={X} label="Fechar" onPress={onClose} />
          <Text style={{ fontWeight: '600' }}>{formatDayMonth(photo.taken_at)}</Text>
          <IconButton icon={Trash2} label="Excluir foto" onPress={onDelete} />
        </Row>
      </View>
    </Modal>
  );
}
