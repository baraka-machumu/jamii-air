// A chat by its id: where a chat push lands (it names the chat, not the person). Same screen.
import { useLocalSearchParams } from 'expo-router';
import { useChatHeadById } from '@/api/chat';
import { ChatScreen } from '@/components/chat/ChatScreen';

export default function ChatById() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ChatScreen head={useChatHeadById(id)} />;
}
