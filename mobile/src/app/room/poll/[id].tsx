// A new poll in your room (App Flow §16.6 step 5; BR-UD-05): the question (≤ 300) and two to four
// different options (≤ 80 each); Post poll goes back to the room, where it shows at once.
import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/errors';
import { MAX_POLL_OPTION, MAX_POLL_QUESTION } from '@/api/rooms';
import { Button } from '@/components/Button';
import { FormMessage } from '@/components/FormScreen';
import { Header } from '@/components/Header';
import { Icon } from '@/components/Icon';
import { useAndroidKeyboardHeight } from '@/components/keyboard';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { newPostKey, sendRoomPost } from '@/rooms/post';
import { useTheme } from '@/theme/ThemeProvider';
import { touchTarget } from '@/theme/tokens';

export default function NewPoll() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, space } = useTheme();
  const keyboard = useAndroidKeyboardHeight();
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const key = useRef(newPostKey());

  const filled = options.map((o) => o.trim()).filter(Boolean);
  const distinct = new Set(filled.map((o) => o.toLowerCase())).size === filled.length;
  const valid = question.trim().length > 0 && filled.length >= 2 && distinct;

  const post = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await sendRoomPost(queryClient, id, { kind: 'POLL', body: question, options: filled }, key.current);
      router.back();
    } catch (e) {
      setError(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={t('rooms.newPoll')} />
      <KeyboardAvoidingView style={[styles.fill, { paddingBottom: keyboard }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.md, paddingBottom: space.lg }}>
          <TextField label={t('rooms.question')} value={question} onChangeText={setQuestion} maxLength={MAX_POLL_QUESTION} multiline testID="poll-question" />
          {options.map((option, i) => (
            <View key={i} style={styles.option}>
              <TextField label={t('rooms.option', { n: i + 1 })} value={option} maxLength={MAX_POLL_OPTION} testID={`poll-option-${i}`}
                onChangeText={(text) => setOptions((all) => all.map((o, j) => (j === i ? text : o)))} style={styles.fill} />
              {options.length > 2 ? (
                <Pressable onPress={() => setOptions((all) => all.filter((_, j) => j !== i))} accessibilityRole="button"
                  accessibilityLabel={t('rooms.removeOption', { n: i + 1 })} style={styles.remove}>
                  <Icon name="close" size={18} color={colors.textMuted} />
                </Pressable>
              ) : null}
            </View>
          ))}
          {options.length < 4 ? (
            <Button kind="tertiary" label={t('rooms.addOption')} onPress={() => setOptions((all) => [...all, ''])} />
          ) : null}
          {!distinct ? <FormMessage text={t('rooms.optionsDiffer')} /> : null}
          <FormMessage text={error} />
          <Button label={t('rooms.postPoll')} onPress={() => void post()} loading={busy} disabled={!valid} testID="poll-post" />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  option: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  remove: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center' },
});
