// New chat (App Flow §16.7 step 1): pick a person. People you follow come first when nothing is
// typed (the search's own ranking); typing searches everyone. A tap opens the chat with them.
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/errors';
import { useUserSearch } from '@/api/people';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { SearchField } from '@/components/SearchField';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { UserRow } from '@/components/UserRow';
import { useDebounced } from '@/people/useDebounced';
import { useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

export default function NewChat() {
  const { t } = useTranslation();
  const router = useRouter();
  const { space } = useTheme();
  const me = useSession((s) => s.user?.id);
  const [query, setQuery] = useState('');
  const search = useUserSearch(useDebounced(query.trim()));
  const people = (search.data?.items ?? []).filter((u) => u.id !== me);

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={t('chat.new')} />
      <View style={{ paddingVertical: space.xs }}>
        <SearchField value={query} onChangeText={setQuery} placeholder={t('chat.searchPeople')} accessibilityLabel={t('chat.searchPeople')} autoFocus />
      </View>
      {search.isPending ? <Spinner style={styles.center} /> : (
        <FlatList
          data={people}
          keyExtractor={(u) => u.id}
          renderItem={({ item }) => (
            <UserRow user={item} onPress={() => router.replace({ pathname: '/chat/[userId]', params: { userId: item.id } })} />
          )}
          ListEmptyComponent={<Text muted style={[styles.textCenter, { padding: space.lg }]}>
            {search.isError ? errorMessage(search.error, t) : t('chat.noPeople')}
          </Text>}
          keyboardShouldPersistTaps="handled"
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center' },
  textCenter: { textAlign: 'center' },
});
