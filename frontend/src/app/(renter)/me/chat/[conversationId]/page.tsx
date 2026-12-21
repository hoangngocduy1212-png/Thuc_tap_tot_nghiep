'use client';

import { useParams } from 'next/navigation';
import { ChatWorkspace } from '@/features/chat/components/ChatWorkspace';

export default function RenterConversationPage() {
  const { conversationId } = useParams<{ conversationId: string }>();
  return <ChatWorkspace role="renter" conversationId={conversationId} />;
}