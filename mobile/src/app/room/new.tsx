// Start a room (App Flow §16.6 step 6; BR-UD-01), and Edit room with `?id=` (step 5): a photo,
// the name (2–60, unique among your rooms), what it is about (≤ 300), a topic, and "Show in Rooms
// to join" (off: only people with the link can open it). Create room opens the new, empty room as
// its host; Save goes back to it.
import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { api, call } from '@/api/client';
import { errorMessage } from '@/api/errors';
import { MAX_ROOM_ABOUT, MAX_ROOM_NAME, refreshRoomLists, type Room, roomKey, ROOM_TOPICS, type RoomTopic, useRoom } from '@/api/rooms';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { FormMessage } from '@/components/FormScreen';
import { Header } from '@/components/Header';
import { useAndroidKeyboardHeight } from '@/components/keyboard';
import { Screen } from '@/components/Screen';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { TextField } from '@/components/TextField';
import { pickImage } from '@/media/pickImage';
import { prepareImage, uploadImage } from '@/media/upload';
import { useTheme } from '@/theme/ThemeProvider';
import { maxFontScale } from '@/theme/tokens';

export default function StartRoom() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const room = useRoom(id ?? '');
  if (id && !room.data) return <Screen><Header title="" /><Spinner style={styles.fill} /></Screen>;
  return <RoomForm room={id ? room.data : undefined} />;
}

function RoomForm({ room }: { room?: Room }) {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, space } = useTheme();
  const keyboard = useAndroidKeyboardHeight();
  const [name, setName] = useState(room?.name ?? '');
  const [about, setAbout] = useState(room?.about ?? '');
  const [topic, setTopic] = useState<RoomTopic | null>((room?.topic as RoomTopic | undefined) ?? null);
  const [listed, setListed] = useState(room?.isListed ?? true);
  const [photo, setPhoto] = useState<{ uri: string; width: number; height: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const valid = name.trim().length >= 2 && !!topic;

  const choosePhoto = async () => {
    const picked = await pickImage('library', t, { square: true });
    if (picked) setPhoto(picked);
  };

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const avatarMediaId = photo ? await uploadImage(await prepareImage(photo.uri, photo.width, photo.height, 1024), 'AVATAR') : undefined;
      if (room) {
        const saved = await call(api.PATCH('/api/v1/rooms/{id}', {
          params: { path: { id: room.id } },
          body: { name: name.trim(), about: about.trim() || null, topic: topic!, isListed: listed, ...(avatarMediaId && { avatarMediaId }) },
        }));
        queryClient.setQueryData(roomKey(room.id), saved);
        refreshRoomLists(queryClient);
        router.back();
      } else {
        const created = await call(api.POST('/api/v1/rooms', {
          body: { name: name.trim(), ...(about.trim() && { about: about.trim() }), topic: topic!, isListed: listed, ...(avatarMediaId && { avatarMediaId }) },
        }));
        queryClient.setQueryData(roomKey(created.id), created);
        refreshRoomLists(queryClient);
        router.replace({ pathname: '/r/[id]', params: { id: created.id } });
      }
    } catch (e) {
      setError(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  };

  const shown = photo?.uri ?? room?.avatarLargeUrl ?? room?.avatarUrl ?? null;

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={room ? t('rooms.edit') : t('rooms.start')} />
      <KeyboardAvoidingView style={[styles.fill, { paddingBottom: keyboard }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.md, paddingBottom: space.lg }}>
          <Pressable onPress={() => void choosePhoto()} disabled={busy} accessibilityRole="button" accessibilityLabel={t('rooms.choosePhoto')} style={styles.photo}>
            <View>
              <Avatar uri={shown} name={name || '?'} size={96} />
              {busy && photo ? <ActivityIndicator style={StyleSheet.absoluteFill} color="#FFFFFF" /> : null}
            </View>
            <Text variant="button" color={colors.primary}>{t('rooms.choosePhoto')}</Text>
          </Pressable>
          <TextField label={t('rooms.name')} value={name} onChangeText={setName} maxLength={MAX_ROOM_NAME} autoCapitalize="words" testID="room-name" />
          <TextField label={t('rooms.about')} value={about} onChangeText={setAbout} maxLength={MAX_ROOM_ABOUT} multiline
            helper={t('rooms.aboutHelper')} testID="room-about" />
          <View style={{ gap: space.xs }}>
            <Text variant="bodyStrong">{t('rooms.topic')}</Text>
            <View accessibilityRole="radiogroup" accessibilityLabel={t('rooms.topic')} style={styles.topics}>
              {ROOM_TOPICS.map((value) => {
                const on = topic === value;
                return (
                  <Pressable key={value} onPress={() => setTopic(value)} accessibilityRole="radio" accessibilityState={{ checked: on }}
                    accessibilityLabel={t(`rooms.topics.${value}`)} testID={`room-topic-${value}`}
                    style={[styles.topic, { backgroundColor: on ? colors.accent : colors.surface, borderColor: on ? colors.accent : colors.border }]}>
                    <Text variant="chip" color={on ? '#FFFFFF' : colors.text} maxFontSizeMultiplier={maxFontScale.compact}>{t(`rooms.topics.${value}`)}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <View style={styles.switchRow}>
            <View style={styles.fill}>
              <Text variant="bodyStrong">{t('rooms.listed')}</Text>
              <Text variant="caption" muted>{listed ? t('rooms.listedOn') : t('rooms.listedOff')}</Text>
            </View>
            <Switch value={listed} onValueChange={setListed} accessibilityLabel={t('rooms.listed')} testID="room-listed" />
          </View>
          <FormMessage text={error} />
          <Button label={room ? t('common.save') : t('rooms.create')} onPress={() => void submit()} loading={busy} disabled={!valid} testID="room-create" />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  photo: { alignItems: 'center', gap: 8, paddingTop: 8 },
  topics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  topic: { borderRadius: 16, borderWidth: 1, paddingHorizontal: 12, minHeight: 34, justifyContent: 'center' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
