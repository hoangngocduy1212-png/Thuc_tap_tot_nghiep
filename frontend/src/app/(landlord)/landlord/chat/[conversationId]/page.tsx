'use client';

import { useParams } from 'next/navigation';
import { ChatWorkspace } from '@/features/chat/components/ChatWorkspace';

export default function LandlordConversationPage() {
  const { conversationId } = useParams<{ conversationId: string }>();
  return <ChatWorkspace role="landlord" conversationId={conversationId} />;
}