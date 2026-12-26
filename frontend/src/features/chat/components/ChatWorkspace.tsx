'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type SetStateAction } from 'react';
import type { Socket } from 'socket.io-client';
import { PageContainer } from '@/components/layout/PageContainer';
import { PublicNavigation } from '@/components/layout/PublicNavigation';
import { getCurrentUser } from '@/features/auth/api/auth.api';
import { getLandlordListings } from '@/features/listings/api/listings.api';
import type { PublicListing } from '@/features/listings/types';
import { formatChatDay, formatChatListTime, formatChatTime, formatVnd } from '@/lib/formatters';
import { connectNotificationSocket } from '@/lib/socket';
import { useAuthStore } from '@/store/authStore';
import { useChatStore } from '@/store/chatStore';
import { CHAT_CONFIG } from '../constants';
import { getConversation, getConversations, getMessages, markConversationRead, sendMessage } from '../api/chat.api';
import type { ChatConversation, ChatMessage, ListingSnapshot } from '../types';
import { mergeChatMessages, type LocalChatMessage } from '../messageState';

type ChatRole = 'renter' | 'landlord';
type LocalMessage = LocalChatMessage;

function isAccountLockedError(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && 'response' in error &&
    (error as { response?: { data?: { error?: { code?: string } } } }).response?.data?.error?.code === 'ACCOUNT_LOCKED');
}

function displayPreview(conversation: ChatConversation, userId?: string): string {
  if (!conversation.lastMessage) return 'Bắt đầu cuộc trò chuyện';
  const prefix = conversation.lastMessage.senderId === userId ? 'Bạn: ' : '';
  if (conversation.lastMessage.type === 'listing_card') return `${prefix}[Phòng] ${conversation.listing?.title ?? 'Tin phòng'}`;
  if (conversation.lastMessage.type === 'system') return conversation.lastMessage.content;
  return `${prefix}${conversation.lastMessage.content}`;
}

function sameDay(left: string, right: string): boolean {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(left)) ===
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(right));
}

function isGrouped(left: LocalMessage | undefined, right: LocalMessage | undefined): boolean {
  return Boolean(left && right && left.senderId === right.senderId && left.type === right.type &&
    new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime() <= CHAT_CONFIG.groupWindowMs);
}

function LinkedText({ content }: { content: string }) {
  const parts = content.split(/(https?:\/\/[^\s]+)/g);
  return <span className="whitespace-pre-wrap break-words">{parts.map((part, index) => /^https?:\/\//.test(part)
    ? <a key={`${part}-${index}`} href={part} target="_blank" rel="noreferrer" className="underline decoration-white/60 underline-offset-2">{part}</a>
    : part)}</span>;
}

function ListingMessageCard({ snapshot, currentListing, mine, renterName }: {
  snapshot: ListingSnapshot;
  currentListing: ChatConversation['listing'];
  mine: boolean;
  renterName: string;
}) {
  const unavailable = !currentListing || currentListing.deleted || currentListing.status !== 'approved';
  const href = `/listings/${snapshot.listingId}`;
  const card = <div className="w-[min(270px,calc(100vw-112px))] overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-sm">
    <div className="relative h-32 bg-gray-100">
      {snapshot.imageUrl ? <Image src={snapshot.imageUrl} alt={snapshot.title} fill sizes="270px" unoptimized className="object-cover" /> : <div className="grid h-full place-items-center text-xs text-gray-400">Chưa có ảnh</div>}
      <span className={`absolute left-2 top-2 rounded-full px-2 py-1 text-[10px] font-bold ${snapshot.roomStatus === 'available' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-700'}`}>{snapshot.roomStatus === 'available' ? 'Còn phòng lúc gửi' : 'Hết phòng lúc gửi'}</span>
    </div>
    <div className="p-3">
      <p className="line-clamp-2 text-[13px] font-extrabold leading-5 text-gray-900">{snapshot.title}</p>
      <p className="mt-1 text-sm font-extrabold text-vinrent">{formatVnd(snapshot.price)} <span className="text-[10px] font-semibold text-gray-500">/ tháng</span></p>
      <p className="mt-1 text-[11px] text-gray-600">{snapshot.area} m² · {snapshot.areaName}</p>
      <p className="mt-0.5 line-clamp-1 text-[11px] text-gray-500">{snapshot.address}</p>
      {unavailable && <p className="mt-2 border-t border-gray-100 pt-2 text-[10px] font-semibold text-gray-500">Tin không còn hiển thị</p>}
    </div>
  </div>;
  return <div className={`max-w-[300px] ${mine ? 'items-end' : 'items-start'}`}>
    <p className="mb-1 text-[10px] text-gray-500">{mine ? 'Bạn đang hỏi về phòng này' : `${renterName} quan tâm phòng này`}</p>
    {unavailable ? card : <Link href={href} aria-label={`Mở tin ${snapshot.title}`} className="block transition hover:-translate-y-0.5">{card}</Link>}
  </div>;
}

export function ChatWorkspace({ role, conversationId }: { role: ChatRole; conversationId?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const setSession = useAuthStore((state) => state.setSession);
  const conversations = useChatStore((state) => state.conversations);
  const unreadCount = useChatStore((state) => state.unreadCount);
  const setInbox = useChatStore((state) => state.setInbox);
  const appendInbox = useChatStore((state) => state.appendInbox);
  const upsertConversation = useChatStore((state) => state.upsertConversation);
  const updateConversationReadState = useChatStore((state) => state.updateConversationReadState);
  const updateConversationPreview = useChatStore((state) => state.updateConversationPreview);
  const markInboxRead = useChatStore((state) => state.markConversationRead);
  const [authorized, setAuthorized] = useState(false);
  const [inboxLoading, setInboxLoading] = useState(true);
  const [inboxPage, setInboxPage] = useState(1);
  const [inboxTotal, setInboxTotal] = useState(0);
  const [loadingMoreInbox, setLoadingMoreInbox] = useState(false);
  const [inboxError, setInboxError] = useState('');
  const [messageLoading, setMessageLoading] = useState(Boolean(conversationId));
  const [messageError, setMessageError] = useState('');
  const [messages, setMessages] = useState<LocalMessage[]>([]);
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [search, setSearch] = useState('');
  const [listingFilter, setListingFilter] = useState('');
  const [listings, setListings] = useState<PublicListing[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [lockedByServer, setLockedByServer] = useState(false);
  const [connected, setConnected] = useState(true);
  const [showNewMessages, setShowNewMessages] = useState(false);
  const [toast, setToast] = useState('');
  const socketRef = useRef<Socket | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingLastSentRef = useRef(0);
  const wasNearBottomRef = useRef(true);
  const shouldScrollToBottomRef = useRef(true);
  const pendingScrollHeightRef = useRef<number | null>(null);
  const pendingReadRequestsRef = useRef(new Set<string>());

  function updateMessages(next: SetStateAction<LocalMessage[]>): void {
    setMessages(next);
  }

  const activeConversation = conversations.find((item) => item._id === conversationId);
  const activeConversationRef = useRef(activeConversation);
  activeConversationRef.current = activeConversation;
  const conversationIdRef = useRef(conversationId);
  conversationIdRef.current = conversationId;
  const displayMessages = useMemo(() => [...messages].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() || a._id.localeCompare(b._id)), [messages]);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const filteredConversations = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase('vi');
    return conversations.filter((conversation) => {
      if (listingFilter && conversation.listing?.id !== listingFilter) return false;
      if (!needle) return true;
      return `${conversation.otherParticipant?.name ?? ''} ${conversation.listing?.title ?? ''} ${conversation.roommatePost?.title ?? ''}`.toLocaleLowerCase('vi').includes(needle);
    });
  }, [conversations, listingFilter, search]);
  const latestListingCard = [...messages].reverse().find((message) => message.type === 'listing_card' && message.listingSnapshot);
  const listingSnapshot = latestListingCard?.listingSnapshot;
  const currentListing = activeConversation?.listing;
  const otherStatusLocked = activeConversation?.otherParticipant?.status === 'locked';
  const accountLocked = user?.status === 'locked' || lockedByServer;
  const canOpenListing = Boolean(currentListing && !currentListing.deleted && currentListing.status === 'approved');
  const canOpenRoommatePost = Boolean(activeConversation?.roommatePost?.id && !activeConversation.roommatePost.deleted);
  const otherReadState = activeConversation?.readState?.find((state) => state.userId !== user?.id);
  const lastMine = [...displayMessages].reverse().find((message) => message.senderId === user?.id && message.delivery !== 'failed');
  const lastMineSeen = Boolean(lastMine && otherReadState?.lastReadAt && new Date(otherReadState.lastReadAt).getTime() >= new Date(lastMine.createdAt).getTime());

  const selectConversation = useCallback((selectedConversationId: string) => {
    router.push(`${role === 'landlord' ? '/landlord/chat' : '/me/chat'}/${selectedConversationId}`);
  }, [role, router]);

  const markConversationReadOnce = useCallback(async (targetConversationId: string) => {
    if (pendingReadRequestsRef.current.has(targetConversationId)) return;
    pendingReadRequestsRef.current.add(targetConversationId);
    try {
      const lastReadAt = await markConversationRead(targetConversationId);
      updateConversationReadState(targetConversationId, user?.id ?? '', lastReadAt);
      markInboxRead(targetConversationId);
    } catch {
      return;
    } finally {
      pendingReadRequestsRef.current.delete(targetConversationId);
    }
  }, [markInboxRead, updateConversationReadState, user?.id]);

  const refreshInbox = useCallback(async () => {
    setInboxError('');
    try {
      const result = await getConversations({ page: 1, limit: CHAT_CONFIG.inboxPageSize, type: 'all', ...(listingFilter ? { listingId: listingFilter } : {}) });
      setInbox(result.conversations, result.meta.unreadCount);
      setInboxPage(1);
      setInboxTotal(result.meta.total);
    } catch (error) {
      setInboxError(error instanceof Error ? error.message : 'Không tải được danh sách hội thoại.');
    } finally {
      setInboxLoading(false);
    }
  }, [listingFilter, setInbox]);

  const refreshInboxRef = useRef(refreshInbox);
  refreshInboxRef.current = refreshInbox;

  useEffect(() => {
    let active = true;
    async function authorize() {
      let currentUser = user;
      const currentToken = token ?? localStorage.getItem('vinrent_token');
      if (!currentToken) {
        router.replace(`/login?returnTo=${encodeURIComponent(pathname)}`);
        return;
      }
      if (!currentUser) {
        try {
          currentUser = await getCurrentUser();
          if (active) setSession(currentToken, currentUser);
        } catch {
          router.replace(`/login?returnTo=${encodeURIComponent(pathname)}`);
          return;
        }
      }
      if (!active || !currentUser) return;
      if (currentUser.role !== role) {
        router.replace(currentUser.role === 'landlord' ? '/landlord/chat' : currentUser.role === 'renter' ? '/me/chat' : currentUser.role === 'cskh' ? '/cskh/conversations' : '/admin/listings');
        return;
      }
      setAuthorized(true);
    }
    void authorize();
    return () => { active = false; };
  }, [pathname, role, router, setSession, token, user]);

  useEffect(() => {
    if (!authorized) return;
    void refreshInbox();
  }, [authorized, refreshInbox]);

  useEffect(() => {
    if (role !== 'landlord' || !authorized) return;
    getLandlordListings().then(setListings).catch(() => setListings([]));
  }, [authorized, role]);

  useEffect(() => {
    if (!conversationId || !authorized) {
      updateMessages([]);
      setMessageLoading(false);
      return;
    }
    let active = true;
    setMessageLoading(true);
    setMessageError('');
    updateMessages([]);
    const conversationPromise = activeConversationRef.current
      ? Promise.resolve(activeConversationRef.current)
      : getConversation(conversationId).then((conversation) => {
        if (active) {
          activeConversationRef.current = conversation;
          upsertConversation(conversation);
        }
        return conversation;
      });
    Promise.all([getMessages(conversationId, undefined, CHAT_CONFIG.pageSize), conversationPromise]).then(([result, conversation]) => {
      if (!active) return;
      const loaded = result.map((message) => ({ ...message, delivery: message.senderId === user?.id ? 'sent' as const : undefined }));
      shouldScrollToBottomRef.current = true;
      updateMessages((current) => mergeChatMessages(current, loaded));
      setHasOlderMessages(result.length === CHAT_CONFIG.pageSize);
      setMessageLoading(false);
      setShowNewMessages(false);
      if (user?.id && hasUnreadIncoming(loaded, conversation, user.id)) {
        void markConversationReadOnce(conversationId);
      }
    }).catch((error) => {
      if (!active) return;
      if (isAccountLockedError(error)) setLockedByServer(true);
      setMessageError(error instanceof Error ? error.message : 'Không tải được tin nhắn.');
      setMessageLoading(false);
    });
    if (window.location.search.includes('focus=1')) window.setTimeout(() => textareaRef.current?.focus(), 150);
    return () => { active = false; };
  }, [authorized, conversationId, markConversationReadOnce, upsertConversation, user?.id]);

  useEffect(() => {
    if (!authorized || !token) return;
    const socket = connectNotificationSocket(token);
    socketRef.current = socket;
    setConnected(socket.connected);
    let firstConnect = !socket.connected;
    const joinConversation = () => {
      if (conversationId) socket.emit('conversation:join', { conversationId });
    };
    const onConnect = () => {
      setConnected(true);
      joinConversation();
      if (firstConnect) {
        firstConnect = false;
        return;
      }
      void refreshInboxRef.current();
      if (conversationId) {
        const targetConversationId = conversationId;
        void getMessages(targetConversationId, undefined, CHAT_CONFIG.pageSize).then((result) => {
          if (conversationIdRef.current !== targetConversationId) return;
          const loaded = result.map((message) => ({ ...message, delivery: message.senderId === user?.id ? 'sent' as const : undefined }));
          updateMessages((current) => mergeChatMessages(current, loaded));
          if (user?.id && hasUnreadIncoming(loaded, activeConversationRef.current, user.id)) {
            void markConversationReadOnce(targetConversationId);
          }
        });
      }
    };
    const onDisconnect = () => setConnected(false);
    const onConnectError = () => setConnected(false);
    const onConversationUpdated = (event: { conversationId: string; lastMessage?: ChatConversation['lastMessage']; lastMessageAt?: string }) => {
      if (event.lastMessage && event.lastMessageAt) updateConversationPreview(event.conversationId, event.lastMessage, event.lastMessageAt);
    };
    const onMessageNew = (incoming: ChatMessage) => {
      if (incoming.conversationId !== conversationId || messagesRef.current.some((message) => message._id === incoming._id)) return;
      const nearBottom = wasNearBottomRef.current;
      const received = { ...incoming, delivery: incoming.senderId === user?.id ? 'sent' as const : undefined };
      updateMessages((current) => mergeChatMessages(current, [received]));
      if (nearBottom) {
        wasNearBottomRef.current = true;
        shouldScrollToBottomRef.current = true;
      }
      else setShowNewMessages(true);
      const currentConversation = activeConversationRef.current;
      if (user?.id && hasUnreadIncoming([received], currentConversation, user.id)) {
        void markConversationReadOnce(incoming.conversationId);
      }
    };
    const onMessageRead = (event: { userId: string; lastReadAt: string }) => {
      if (event.userId !== user?.id && conversationId) updateConversationReadState(conversationId, event.userId, event.lastReadAt);
    };
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.on('conversation:updated', onConversationUpdated);
    socket.on('message:new', onMessageNew);
    socket.on('message:read', onMessageRead);
    if (socket.connected) joinConversation();
    return () => {
      if (conversationId) socket.emit('conversation:leave', { conversationId });
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.off('conversation:updated', onConversationUpdated);
      socket.off('message:new', onMessageNew);
      socket.off('message:read', onMessageRead);
      socketRef.current = null;
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    };
  }, [authorized, conversationId, markConversationReadOnce, token, updateConversationPreview, updateConversationReadState, user?.id]);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    if (pendingScrollHeightRef.current !== null) {
      element.scrollTop += element.scrollHeight - pendingScrollHeightRef.current;
      pendingScrollHeightRef.current = null;
      shouldScrollToBottomRef.current = false;
    } else if (shouldScrollToBottomRef.current && wasNearBottomRef.current) {
      element.scrollTop = element.scrollHeight;
      shouldScrollToBottomRef.current = false;
      setShowNewMessages(false);
    }
  }, [displayMessages.length]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  async function loadOlder() {
    if (!conversationId || !hasOlderMessages || loadingOlder || !displayMessages.length || !scrollRef.current) return;
    setLoadingOlder(true);
    const element = scrollRef.current;
    const oldHeight = element.scrollHeight;
    try {
      const page = await getMessages(conversationId, displayMessages[0]._id, CHAT_CONFIG.pageSize);
      pendingScrollHeightRef.current = oldHeight;
      const older = page.map((message) => ({ ...message, delivery: message.senderId === user?.id ? 'sent' as const : undefined }));
      updateMessages((current) => mergeChatMessages(current, older));
      setHasOlderMessages(page.length === CHAT_CONFIG.pageSize);
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Không tải được tin cũ.');
    } finally {
      setLoadingOlder(false);
    }
  }

  async function loadMoreInbox() {
    if (loadingMoreInbox || conversations.length >= inboxTotal) return;
    setLoadingMoreInbox(true);
    try {
      const nextPage = inboxPage + 1;
      const result = await getConversations({ page: nextPage, limit: CHAT_CONFIG.inboxPageSize, ...(listingFilter ? { listingId: listingFilter } : {}) });
      appendInbox(result.conversations);
      setInboxPage(nextPage);
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Không tải thêm được hội thoại.');
    } finally {
      setLoadingMoreInbox(false);
    }
  }

  function onScroll() {
    const element = scrollRef.current;
    if (!element) return;
    wasNearBottomRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < CHAT_CONFIG.nearBottomPx;
    if (wasNearBottomRef.current) setShowNewMessages(false);
    if (element.scrollTop < 35) void loadOlder();
  }

  function setTextareaValue(value: string) {
    setDraft(value);
    const field = textareaRef.current;
    if (field) {
      field.style.height = 'auto';
      field.style.height = `${Math.min(field.scrollHeight, 104)}px`;
    }
    if (!conversationId || !socketRef.current) return;
    const now = Date.now();
    if (value.trim() && now - typingLastSentRef.current > CHAT_CONFIG.typingThrottleMs) {
      socketRef.current.emit('typing:start', { conversationId });
      typingLastSentRef.current = now;
    }
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => socketRef.current?.emit('typing:stop', { conversationId }), CHAT_CONFIG.typingTimeoutMs);
  }

  async function sendDraft(event?: FormEvent) {
    event?.preventDefault();
    const content = draft.trim();
    if (!content || !conversationId || sending || accountLocked || otherStatusLocked) return;
    const tempId = `temp:${crypto.randomUUID()}`;
    const optimistic: LocalMessage = {
      _id: tempId,
      clientId: tempId,
      conversationId,
      senderId: user?.id ?? null,
      senderType: 'user',
      content,
      type: 'text',
      createdAt: new Date().toISOString(),
      delivery: 'sending',
      retryContent: content,
    };
    updateMessages((current) => [...current, optimistic]);
    wasNearBottomRef.current = true;
    shouldScrollToBottomRef.current = true;
    setDraft('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
    setSending(true);
    try {
      const sent = await sendMessage(conversationId, content, tempId);
      updateMessages((current) => mergeChatMessages(current, [{ ...sent, delivery: 'sent' }]));
      updateConversationPreview(conversationId, { type: 'text', content: sent.content.slice(0, 180), senderId: sent.senderId ?? undefined }, sent.createdAt);
    } catch (error) {
      if (isAccountLockedError(error)) setLockedByServer(true);
      updateMessages((current) => current.map((message) => message._id === tempId ? { ...message, delivery: 'failed' } : message));
      setToast(error instanceof Error ? error.message : 'Gửi tin nhắn không thành công.');
    } finally {
      setSending(false);
    }
  }

  async function retryMessage(message: LocalMessage) {
    if (!conversationId || !message.retryContent) return;
    updateMessages((current) => current.map((item) => item._id === message._id ? { ...item, delivery: 'sending' } : item));
    try {
      const sent = await sendMessage(conversationId, message.retryContent, message.clientId);
      updateMessages((current) => mergeChatMessages(current, [{ ...sent, delivery: 'sent' }]));
      updateConversationPreview(conversationId, { type: 'text', content: sent.content.slice(0, 180), senderId: sent.senderId ?? undefined }, sent.createdAt);
    } catch (error) {
      if (isAccountLockedError(error)) setLockedByServer(true);
      updateMessages((current) => current.map((item) => item._id === message._id ? { ...item, delivery: 'failed' } : item));
    }
  }

  function onComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void sendDraft();
    }
  }

  if (!authorized) return <><PublicNavigation /><PageContainer><div className="h-[62vh] animate-pulse rounded-xl border border-gray-200 bg-white" /></PageContainer></>;

  const inboxPanel = <aside className={`${conversationId ? 'hidden lg:flex' : 'flex'} min-h-0 flex-col border-r border-gray-100 bg-white lg:w-[340px] lg:shrink-0`}>
    <div className="border-b border-gray-100 px-4 pb-3 pt-4">
      <div className="flex items-center justify-between"><h1 className="text-[22px] font-extrabold text-ink">Tin nhắn</h1>{unreadCount > 0 && <span className="rounded-full bg-red-50 px-2 py-1 text-[10px] font-bold text-vinrent">{unreadCount > 99 ? '99+' : unreadCount} chưa đọc</span>}</div>
      <label className="mt-3 flex h-10 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-gray-400">
        <span aria-hidden="true">⌕</span><input aria-label="Tìm theo tên người hoặc tin đăng" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm người hoặc tin đăng" className="min-w-0 flex-1 bg-transparent text-[12px] text-gray-800 outline-none placeholder:text-gray-400" />
      </label>
      {role === 'landlord' && <select aria-label="Lọc theo tin đăng" value={listingFilter} onChange={(event) => { setListingFilter(event.target.value); setInboxPage(1); if (conversationId) router.push('/landlord/chat'); }} className="mt-2 h-9 w-full rounded-lg border border-gray-200 bg-white px-2.5 text-xs text-gray-700 outline-none focus:border-vinrent"><option value="">Tất cả tin đăng</option>{listings.map((listing) => <option key={listing._id} value={listing._id}>{listing.title}</option>)}</select>}
    </div>
    <div className="min-h-0 flex-1 overflow-y-auto">
      {inboxLoading && conversations.length === 0 ? <div className="space-y-2 p-3" aria-label="Đang tải hội thoại">{Array.from({ length: 5 }, (_, index) => <div key={index} className="flex gap-3 rounded-lg p-3"><div className="h-11 w-11 animate-pulse rounded-full bg-gray-100" /><div className="flex-1 space-y-2 pt-1"><div className="h-3 w-2/3 animate-pulse rounded bg-gray-100" /><div className="h-3 w-5/6 animate-pulse rounded bg-gray-100" /></div></div>)}</div>
        : inboxError && conversations.length === 0 ? <div className="p-5 text-center"><p role="alert" className="text-xs text-gray-600">{inboxError}</p><button type="button" onClick={() => { setInboxLoading(true); void refreshInbox(); }} className="mt-3 rounded-lg border border-gray-200 px-3 py-2 text-xs font-bold text-gray-700">Thử lại</button></div>
        : filteredConversations.length === 0 ? <div className="m-3 rounded-xl border border-gray-200 bg-white px-4 py-8 text-center text-[12px] text-gray-500">{search || listingFilter ? 'Không tìm thấy hội thoại phù hợp.' : 'Bạn chưa có cuộc trò chuyện nào.'}</div>
        : filteredConversations.map((conversation) => <ConversationRow key={conversation._id} conversation={conversation} active={conversation._id === conversationId} userId={user?.id} onSelect={selectConversation} />)}
      {!inboxLoading && conversations.length < inboxTotal && !search && <button type="button" onClick={() => void loadMoreInbox()} disabled={loadingMoreInbox} className="w-full px-3 py-3 text-xs font-bold text-vinrent disabled:text-gray-400">{loadingMoreInbox ? 'Đang tải...' : 'Tải thêm hội thoại'}</button>}
    </div>
  </aside>;

  const conversationPanel = <section className={`${conversationId ? 'flex' : 'hidden lg:flex'} min-h-0 min-w-0 flex-1 flex-col bg-white`} aria-label="Khung hội thoại">
    {!conversationId ? <div className="hidden flex-1 flex-col items-center justify-center text-center lg:flex"><span className="grid h-14 w-14 place-items-center rounded-full bg-red-50 text-2xl text-vinrent" aria-hidden="true">✉</span><p className="mt-3 text-sm font-bold text-gray-700">Chọn một cuộc trò chuyện</p><p className="mt-1 text-xs text-gray-500">Tin nhắn sẽ xuất hiện tại đây.</p></div>
      : !activeConversation && messageLoading ? <div className="flex-1 animate-pulse bg-gray-50" aria-label="Đang tải hội thoại" />
      : !activeConversation ? <div className="m-auto max-w-sm p-6 text-center"><p className="text-sm font-bold text-gray-800">Không tìm thấy hội thoại</p><p className="mt-1 text-xs text-gray-500">Hội thoại này không tồn tại hoặc bạn không có quyền truy cập.</p><button type="button" onClick={() => router.push(role === 'landlord' ? '/landlord/chat' : '/me/chat')} className="mt-4 rounded-lg border border-gray-200 px-3 py-2 text-xs font-bold">Quay lại danh sách</button></div>
      : <>
        <header className="flex min-h-[62px] items-center gap-3 border-b border-gray-100 px-3 py-2.5 sm:px-5">
          <button type="button" aria-label="Quay lại danh sách tin nhắn" onClick={() => router.push(role === 'landlord' ? '/landlord/chat' : '/me/chat')} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-gray-200 text-gray-600 lg:hidden">←</button>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-red-50 text-sm font-extrabold text-vinrent">{activeConversation.otherParticipant?.name?.trim().charAt(0).toUpperCase() ?? '?'}</span>
          <div className="min-w-0 flex-1"><h2 className="truncate text-[14px] font-extrabold text-gray-900">{activeConversation.otherParticipant?.name ?? 'Tài khoản'}</h2><p className="truncate text-[11px] text-gray-500">{activeConversation.roommatePost?.title ?? activeConversation.listing?.title ?? 'Tin không còn hiển thị'}</p></div>
          {canOpenRoommatePost && <Link href={`/roommates/${activeConversation.roommatePost?.id}`} aria-label="Xem bài ở ghép" className="hidden h-9 items-center rounded-lg border border-gray-200 px-3 text-[11px] font-bold text-gray-700 hover:border-red-200 hover:text-vinrent sm:inline-flex">Xem bài</Link>}
          {canOpenListing && <Link href={`/listings/${activeConversation.listing?.id}`} aria-label="Xem tin phòng" className="hidden h-9 items-center rounded-lg border border-gray-200 px-3 text-[11px] font-bold text-gray-700 hover:border-red-200 hover:text-vinrent sm:inline-flex">Xem tin</Link>}
        </header>
        {activeConversation.type === 'roommate' ? <div className="flex min-h-[58px] items-center justify-between gap-3 border-b border-gray-100 bg-gray-50/70 px-3 py-2 sm:px-5"><div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-wide text-vinrent">Hội thoại ở ghép</p><p className="truncate text-[12px] font-bold text-gray-800">{activeConversation.roommatePost?.title ?? 'Bài đăng không còn hiển thị'}</p></div>{canOpenRoommatePost && <Link href={`/roommates/${activeConversation.roommatePost?.id}`} className="grid h-9 shrink-0 place-items-center rounded-md border border-gray-200 bg-white px-3 text-[11px] font-bold text-gray-700 hover:border-red-200 hover:text-vinrent">Xem bài</Link>}</div> : <div className="flex min-h-[58px] items-center gap-3 border-b border-gray-100 bg-gray-50/70 px-3 py-2 sm:px-5">
          <span className="relative h-11 w-16 shrink-0 overflow-hidden rounded-md bg-gray-200">{(listingSnapshot?.imageUrl || activeConversation.listing?.imageUrl) && <Image src={listingSnapshot?.imageUrl || activeConversation.listing?.imageUrl || ''} alt="" fill sizes="64px" unoptimized className="object-cover" />}</span>
          <div className="min-w-0 flex-1"><p className="truncate text-[12px] font-extrabold text-gray-800">{listingSnapshot?.title ?? activeConversation.listing?.title ?? 'Tin phòng đã bị gỡ'}</p><p className="mt-0.5 truncate text-[11px] text-gray-600">{formatVnd(listingSnapshot?.price ?? activeConversation.listing?.price)} / tháng · {listingSnapshot?.area ?? activeConversation.listing?.area ?? '—'} m² · {listingSnapshot?.areaName ?? activeConversation.listing?.address ?? ''}</p></div>
          <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ${activeConversation.listing?.roomStatus === 'available' ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-600'}`}>{activeConversation.listing?.roomStatus === 'available' ? 'Còn phòng' : 'Hết phòng'}</span>
          {canOpenListing && <Link href={`/listings/${activeConversation.listing?.id}`} aria-label="Mở thông tin phòng" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-gray-200 bg-white text-gray-600 sm:hidden">↗</Link>}
        </div>}
        {!connected && <div role="status" className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-center text-[10px] font-semibold text-amber-800">Đang kết nối lại...</div>}
        {accountLocked && <div role="status" className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-[11px] text-amber-900">Tài khoản của bạn đang bị khóa, không thể gửi tin nhắn.</div>}
        {otherStatusLocked && <div role="status" className="border-b border-gray-200 bg-gray-50 px-4 py-2 text-center text-[11px] text-gray-600">Không thể nhắn tin với tài khoản này.</div>}
        <div ref={scrollRef} onScroll={onScroll} className="relative min-h-0 flex-1 overflow-y-auto bg-white px-3 py-4 sm:px-6">
          {loadingOlder && <p className="pb-3 text-center text-[10px] text-gray-400">Đang tải tin cũ...</p>}
          {messageLoading ? <div className="space-y-4 py-8" aria-label="Đang tải tin nhắn">{[false, true, false].map((right, index) => <div key={index} className={`h-12 w-2/3 animate-pulse rounded-xl bg-gray-100 ${right ? 'ml-auto' : ''}`} />)}</div>
            : messageError ? <div className="m-auto max-w-sm py-12 text-center"><p role="alert" className="text-xs text-gray-600">{messageError}</p><button type="button" onClick={() => { setMessageLoading(true); void getMessages(conversationId, undefined).then((result) => { updateMessages(result); setMessageError(''); setMessageLoading(false); }).catch(() => setMessageLoading(false)); }} className="mt-3 rounded-lg border border-gray-200 px-3 py-2 text-xs font-bold">Thử lại</button></div>
            : displayMessages.map((message, index) => {
              const previous = displayMessages[index - 1];
              const next = displayMessages[index + 1];
              const mine = message.senderId === user?.id;
              const groupedBefore = isGrouped(previous, message);
              const groupedAfter = isGrouped(message, next);
              const showAvatar = !mine && !groupedAfter;
              const changedDay = !previous || !sameDay(previous.createdAt, message.createdAt);
              if (message.type === 'system') return <div key={message.clientId ?? message._id} className="my-5 text-center"><span className="rounded-full bg-gray-100 px-3 py-1 text-[10px] text-gray-500">{message.content}</span></div>;
              return <div key={message.clientId ?? message._id}>
                {changedDay && <div className="my-4 flex items-center gap-3"><span className="h-px flex-1 bg-gray-100" /><span className="shrink-0 text-[10px] font-semibold text-gray-400">{formatChatDay(message.createdAt)}</span><span className="h-px flex-1 bg-gray-100" /></div>}
                <div className={`group flex items-end gap-2 ${mine ? 'justify-end' : 'justify-start'} ${groupedBefore ? 'mt-1' : 'mt-3'}`}>
                  {!mine && <span className="grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-full bg-gray-100 text-[10px] font-bold text-gray-600">{showAvatar ? activeConversation.otherParticipant?.name?.trim().charAt(0).toUpperCase() : ''}</span>}
                  {message.type === 'listing_card' && message.listingSnapshot ? <ListingMessageCard snapshot={message.listingSnapshot} currentListing={activeConversation.listing} mine={mine} renterName={activeConversation.otherParticipant?.name ?? 'Người thuê'} /> : <div className={`relative max-w-[82%] px-3.5 py-2.5 text-[13px] leading-5 shadow-sm sm:max-w-[70%] ${mine ? `bg-vinrent text-white ${groupedBefore ? 'rounded-2xl rounded-tr-md' : 'rounded-2xl rounded-br-md'}` : `bg-gray-100 text-gray-800 ${groupedBefore ? 'rounded-2xl rounded-tl-md' : 'rounded-2xl rounded-bl-md'}`} ${message.delivery === 'sending' ? 'opacity-65' : ''}`} title={formatChatTime(message.createdAt)}>
                    <LinkedText content={message.content} />
                    <span className={`pointer-events-none absolute -bottom-4 ${mine ? 'right-1' : 'left-1'} hidden whitespace-nowrap text-[9px] text-gray-400 group-hover:block`}>{formatChatTime(message.createdAt)}</span>
                    {message.delivery === 'failed' && <span className="mt-1 flex items-center justify-end gap-1 text-[10px] text-red-100"><span aria-hidden="true">!</span><button type="button" onClick={() => void retryMessage(message)} className="underline underline-offset-2">Gửi lại</button></span>}
                    {mine && message.delivery === 'sending' && <span className="mt-0.5 block text-right text-[9px] text-white/70">Đang gửi</span>}
                  </div>}
                </div>
                {mine && message._id === lastMine?._id && <p className="mr-1 mt-1 text-right text-[9px] text-gray-400">{lastMineSeen ? 'Đã xem' : message.delivery === 'sent' ? 'Đã gửi' : ''}</p>}
              </div>;
            })}
          {user?.id && conversationId && <ChatTypingIndicator socket={socketRef.current} conversationId={conversationId} userId={user.id} name={activeConversation.otherParticipant?.name ?? 'Đối phương'} />}
          {showNewMessages && <button type="button" onClick={() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; wasNearBottomRef.current = true; shouldScrollToBottomRef.current = false; setShowNewMessages(false); }} className="sticky bottom-1 left-1/2 mx-auto block rounded-full border border-red-100 bg-white px-3 py-1.5 text-[10px] font-bold text-vinrent shadow-md">Tin nhắn mới ↓</button>}
        </div>
        <form onSubmit={(event) => void sendDraft(event)} className="border-t border-gray-100 bg-white px-3 py-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:px-5">
          <div className="flex items-end gap-2 rounded-xl border border-gray-200 bg-white p-2 focus-within:border-red-300 focus-within:ring-2 focus-within:ring-red-50">
            <textarea ref={textareaRef} aria-label="Nhập tin nhắn" value={draft} onChange={(event) => setTextareaValue(event.target.value)} onKeyDown={onComposerKeyDown} maxLength={CHAT_CONFIG.messageMaxLength} rows={1} disabled={accountLocked || otherStatusLocked} placeholder={accountLocked ? 'Tài khoản bị khóa' : otherStatusLocked ? 'Không thể gửi tin nhắn' : 'Nhập tin nhắn...'} className="max-h-[104px] min-h-[38px] flex-1 resize-none bg-transparent px-2 py-2 text-[13px] leading-5 text-gray-800 outline-none placeholder:text-gray-400 disabled:cursor-not-allowed" />
            <button type="submit" aria-label="Gửi tin nhắn" disabled={!draft.trim() || sending || accountLocked || otherStatusLocked} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-vinrent text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-gray-300"><svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m4 12 16-8-5 16-3-7-8-1Z" /><path d="m12 13 4-5" /></svg></button>
          </div>
          <div className="mt-1 flex justify-between px-1 text-[9px] text-gray-400"><span>Enter để gửi · Shift+Enter xuống dòng</span><span>{draft.length}/{CHAT_CONFIG.messageMaxLength}</span></div>
        </form>
      </>}
  </section>;

  return <>
    <PublicNavigation />
    <PageContainer className="mx-auto max-w-[1320px] px-0 py-0 lg:px-5 lg:py-4">
      <div className="flex h-[calc(100dvh-68px)] min-h-[420px] overflow-hidden border-y border-gray-200 bg-white lg:h-[calc(100dvh-100px)] lg:min-h-[560px] lg:rounded-xl lg:border">
        {inboxPanel}{conversationPanel}
      </div>
    </PageContainer>
    {toast && <div role="status" className="fixed bottom-20 left-1/2 z-[1200] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-lg border border-gray-200 bg-white px-4 py-2.5 text-xs font-semibold text-gray-800 shadow-lg">{toast}</div>}
  </>;
}

function hasUnreadIncoming(messages: LocalMessage[], conversation: ChatConversation | undefined, userId: string): boolean {
  const lastReadAt = conversation?.readState?.find((state) => state.userId === userId)?.lastReadAt;
  const readTime = lastReadAt ? new Date(lastReadAt).getTime() : 0;
  return messages.some((message) => message.senderType !== 'system' && message.senderId !== userId && new Date(message.createdAt).getTime() > readTime);
}

const ConversationRow = memo(function ConversationRow({
  conversation,
  active,
  userId,
  onSelect,
}: {
  conversation: ChatConversation;
  active: boolean;
  userId?: string;
  onSelect: (conversationId: string) => void;
}) {
  const name = conversation.otherParticipant?.name ?? 'Tài khoản';
  return <button type="button" onClick={() => onSelect(conversation._id)} className={`flex w-full items-center gap-3 border-b border-gray-50 px-3 py-3 text-left transition ${active ? 'bg-red-50' : 'hover:bg-gray-50'}`}>
    <span className={`grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full font-extrabold ${conversation.unreadCount ? 'bg-red-100 text-vinrent' : 'bg-gray-100 text-gray-600'}`}>{name.trim().charAt(0).toUpperCase()}</span>
    <span className="min-w-0 flex-1">
      <span className="flex items-center justify-between gap-2"><span className={`truncate text-[13px] ${conversation.unreadCount ? 'font-extrabold text-gray-900' : 'font-bold text-gray-800'}`}>{name}</span><span className={`shrink-0 text-[10px] ${conversation.unreadCount ? 'font-semibold text-vinrent' : 'text-gray-400'}`}>{formatChatListTime(conversation.lastMessageAt)}</span></span>
      <span className="mt-0.5 flex items-center gap-1.5 text-[10px] text-gray-500"><span className="h-5 w-7 shrink-0 overflow-hidden rounded bg-gray-100">{conversation.listing?.imageUrl && <Image src={conversation.listing.imageUrl} alt="" width={28} height={20} unoptimized className="h-full w-full object-cover" />}</span><span className="truncate">{conversation.roommatePost?.title ?? conversation.listing?.title ?? 'Tin không còn hiển thị'}</span></span>
      <span className={`mt-1 block truncate text-[11px] ${conversation.unreadCount ? 'font-bold text-gray-800' : 'text-gray-500'}`}>{displayPreview(conversation, userId)}</span>
    </span>
    {conversation.unreadCount > 0 && <span aria-label={`${conversation.unreadCount} tin chưa đọc`} className="h-2.5 w-2.5 shrink-0 rounded-full bg-vinrent" />}
  </button>;
});

const ChatTypingIndicator = memo(function ChatTypingIndicator({ socket, conversationId, userId, name }: { socket: Socket | null; conversationId: string; userId: string; name: string }) {
  const [typing, setTyping] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!socket) return;
    const stopTyping = () => {
      setTyping(false);
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
    const onTypingStart = (event: { conversationId: string; userId: string }) => {
      if (event.conversationId !== conversationId || event.userId === userId) return;
      setTyping(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(stopTyping, CHAT_CONFIG.typingTimeoutMs);
    };
    const onTypingStop = (event: { conversationId: string; userId: string }) => {
      if (event.conversationId === conversationId && event.userId !== userId) stopTyping();
    };
    socket.on('typing:start', onTypingStart);
    socket.on('typing:stop', onTypingStop);
    return () => {
      socket.off('typing:start', onTypingStart);
      socket.off('typing:stop', onTypingStop);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [conversationId, socket, userId]);

  return typing ? <div className="mt-3 flex items-center gap-2 text-[11px] text-gray-500"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-gray-100">•••</span><span>{name} đang nhập...</span></div> : null;
});