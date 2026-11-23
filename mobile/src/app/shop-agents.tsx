// My shop → Delivery agents (App Flow §16.9 step 5; BR-SH-17; design §9.1; K6 P3.5): add a Kidili
// account by username (up to 20), who gets an invitation to accept or decline; the list with each
// agent's state and open deliveries; **Remove** (their open deliveries come back to the shop). The
// seller can always deliver an order themselves, so they never add themselves.
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/errors';
import { inviteAgent, MAX_AGENTS, removeAgent, type ShopAgent, useShopAgents } from '@/api/deliveries';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { FormMessage } from '@/components/FormScreen';
import { Header } from '@/components/Header';
import { useAndroidKeyboardHeight } from '@/components/keyboard';
import { Screen } from '@/components/Screen';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { TextField } from '@/components/TextField';
import { showToast } from '@/components/Toast';
import { useTheme } from '@/theme/ThemeProvider';

export default function ShopAgentsScreen() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { space } = useTheme();
  const keyboard = useAndroidKeyboardHeight();
  const agents = useShopAgents();
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const list = (agents.data ?? []).filter((a) => a.status === 'ACTIVE' || a.status === 'INVITED');
  const full = list.length >= MAX_AGENTS;

  const add = async () => {
    const name = username.trim().replace(/^@/, '');
    if (!name || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await inviteAgent(queryClient, name);
      setUsername('');
      showToast(t('agents.invited', { username: name }));
    } catch (e) {
      setError(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={t('agents.title')} />
      <KeyboardAvoidingView style={[styles.fill, { paddingBottom: keyboard }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.md, paddingBottom: space.lg }}>
          <Text muted>{t('agents.intro')}</Text>
          <View style={{ gap: space.sm }}>
            <TextField label={t('agents.username')} value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false}
              placeholder="@juma" maxLength={41} helper={full ? t('errors.AGENTS_FULL') : t('agents.usernameHelper')}
              onSubmitEditing={() => void add()} testID="agents-username" />
            <FormMessage text={error} />
            <Button label={t('agents.add')} onPress={() => void add()} loading={busy} disabled={!username.trim() || full} testID="agents-add" />
          </View>
          <View style={{ gap: space.sm }}>
            <Text variant="title" accessibilityRole="header">{t('agents.yours', { count: list.length, max: MAX_AGENTS })}</Text>
            {agents.isPending ? <Spinner /> : agents.isError ? (
              <View style={{ gap: space.xs }}>
                <Text muted>{errorMessage(agents.error, t)}</Text>
                <Button kind="secondary" label={t('common.retry')} onPress={() => void agents.refetch()} />
              </View>
            ) : list.length === 0 ? <Text muted>{t('agents.none')}</Text> : (
              list.map((a) => <AgentRow key={a.userId} agent={a} />)
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

function AgentRow({ agent }: { agent: ShopAgent }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { colors, radius } = useTheme();
  const [busy, setBusy] = useState(false);
  const name = agent.displayName || `@${agent.username}`;
  const state = agent.status === 'INVITED' ? t('agents.state.INVITED')
    : agent.openDeliveries > 0 ? t('agents.openDeliveries', { count: agent.openDeliveries }) : t('agents.state.ACTIVE');

  const remove = () => Alert.alert(t('agents.removeTitle', { name }),
    agent.openDeliveries > 0 ? t('agents.removeBodyOpen', { count: agent.openDeliveries }) : t('agents.removeBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('agents.remove'), style: 'destructive', onPress: () => void (async () => {
        setBusy(true);
        try {
          const back = await removeAgent(queryClient, agent.userId);
          showToast(back > 0 ? t('agents.removedBack', { count: back }) : t('agents.removed'));
        } catch (e) {
          Alert.alert(t('shops.actionFailed'), errorMessage(e, t));
        } finally {
          setBusy(false);
        }
      })() },
    ]);

  return (
    <View style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius.lg }]}
      testID={`agent-${agent.username}`} accessible={false}>
      <Avatar uri={agent.avatarUrl} name={agent.username} size={40} />
      <View style={styles.fill}>
        <Text variant="bodyStrong" numberOfLines={1}>{name}</Text>
        <Text variant="caption" muted numberOfLines={1}>@{agent.username} · {state}</Text>
      </View>
      <Button kind="secondary" label={t('agents.remove')} onPress={remove} loading={busy} style={styles.remove} testID={`agent-remove-${agent.username}`} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, padding: 10 },
  remove: { paddingHorizontal: 14 },
});
