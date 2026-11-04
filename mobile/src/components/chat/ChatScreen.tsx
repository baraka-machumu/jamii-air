// A chat screen around Conversation: its head first (it may have no conversation yet: the first
// message makes it), with a spinner or a Retry until it is there. Shared by /chat/[userId] (from
// the Chats list, a profile's Message, New chat) and /chat/c/[id] (a push names the chat).
import type { UseQueryResult } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import type { ChatHead } from '@/api/chat';
import { errorMessage } from '@/api/errors';
import { Button } from '../Button';
import { Header } from '../Header';
import { Screen } from '../Screen';
import { Spinner } from '../Spinner';
import { Text } from '../Text';
import { Conversation } from './Conversation';

export function ChatScreen({ head }: { head: UseQueryResult<ChatHead> }) {
  const { t } = useTranslation();
  return (
    <Screen padded={false} edges={['top', 'bottom']}>
      {head.data ? <Conversation head={head.data} /> : (
        <View style={styles.fill}>
          <View style={styles.pad}><Header title={t('tabs.chat')} /></View>
          {head.isError ? (
            <View style={[styles.center, { gap: 12 }]}>
              <Text muted style={styles.textCenter}>{errorMessage(head.error, t)}</Text>
              <Button kind="secondary" label={t('common.retry')} onPress={() => void head.refetch()} />
            </View>
          ) : <Spinner style={styles.center} />}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pad: { paddingHorizontal: 16 },
  center: { flex: 1, justifyContent: 'center', padding: 24 },
  textCenter: { textAlign: 'center' },
});
