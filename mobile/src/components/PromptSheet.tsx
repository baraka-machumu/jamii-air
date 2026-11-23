// A sheet that asks for one line of text and sends it (a cancellation's reason, a problem, the
// buyer's handover code, why a delivery failed). The sheet stays open on a refusal and shows why;
// `onSubmit` returns that message, or nothing when it worked.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type KeyboardTypeOptions, View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from './Button';
import { FormMessage } from './FormScreen';
import { closeSheet, openSheet } from './Sheet';
import { Text } from './Text';
import { TextField } from './TextField';

export interface Prompt {
  title: string;
  body?: string;
  label: string;
  placeholder?: string;
  submit: string;
  destructive?: boolean;
  minLength?: number;
  maxLength: number;
  multiline?: boolean;
  keyboardType?: KeyboardTypeOptions;
  /** Keeps only what may be typed (digits for a code). */
  filter?: (text: string) => string;
  /** The error to show, or undefined when it worked (the sheet then closes). */
  onSubmit: (text: string) => Promise<string | undefined>;
  testID?: string;
}

export function openPrompt(prompt: Prompt): void {
  openSheet(<PromptSheet {...prompt} />);
}

function PromptSheet({ title, body, label, placeholder, submit, destructive, minLength = 1, maxLength, multiline, keyboardType,
  filter, onSubmit, testID }: Prompt) {
  const { t } = useTranslation();
  const { space } = useTheme();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const ready = text.trim().length >= minLength && !busy;

  const send = async () => {
    if (!ready) return;
    setBusy(true);
    setError(undefined);
    try {
      const problem = await onSubmit(text.trim());
      if (problem) setError(problem);
      else closeSheet();
    } finally {
      setBusy(false);
    }
  };

  return (
    <View accessibilityViewIsModal style={{ gap: space.sm, paddingVertical: space.xs }}>
      <Text variant="title" accessibilityRole="header">{title}</Text>
      {body ? <Text muted>{body}</Text> : null}
      <TextField label={label} value={text} onChangeText={(v) => setText(filter ? filter(v) : v)} placeholder={placeholder}
        maxLength={maxLength} multiline={multiline} keyboardType={keyboardType} autoFocus testID={testID ? `${testID}-input` : undefined}
        onSubmitEditing={multiline ? undefined : () => void send()} />
      <FormMessage text={error} />
      <Button kind={destructive ? 'destructive' : 'primary'} label={submit} onPress={() => void send()} loading={busy} disabled={!ready}
        testID={testID ? `${testID}-submit` : undefined} />
      <Button kind="tertiary" label={t('common.cancel')} onPress={closeSheet} />
    </View>
  );
}
