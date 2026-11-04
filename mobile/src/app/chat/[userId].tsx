// A chat with one person (App Flow §16.7 step 2), from the Chats list, a profile's Message button
// or New chat (src/components/chat/ChatScreen.tsx).
import { useLocalSearchParams } from 'expo-router';
import { useChatHead } from '@/api/chat';
import { ChatScreen } from '@/components/chat/ChatScreen';

export default function ChatWith() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  return <ChatScreen head={useChatHead(userId)} />;
}
