import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  CircleDashed,
  Menu,
  MessageSquareText,
  Phone,
  Radio,
  Settings,
  ShieldAlert,
  Sparkles,
  Star,
  Users,
  X,
} from 'lucide-react';
import {
  applyMessageTranslation,
  applyMessageTranslations,
  editMessageInList,
  extractMentions,
  filterConversations,
  getStarredMessages,
  getTotalUnreadCount,
  getTranslatableText,
  shouldAutoTranslateMessage,
  toggleMessageReaction,
  toggleMessageTranslationView,
  voteInPoll,
  type AppSettings,
  type CallRecord,
  type ChannelItem,
  type ChatFilter,
  type ConnectedSession,
  type Conversation,
  type DeviceLinkRequestPreview,
  type Message,
  type Participant,
  type RailSection,
  type SecurityEventItem,
  type StatusUpdate,
  type TargetLanguage,
  type UserProfile,
} from './utils/chatLogic';
import {
  enqueueOutboxItem,
  loadDraftsFromStorage,
  loadOutboxFromStorage,
  markOutboxFailed,
  removeOutboxItem,
  saveDraftsToStorage,
  saveOutboxToStorage,
  type OutboxMessageItem,
} from './utils/offlineQueue';
import {
  createInitialChannels,
  DEFAULT_SETTINGS,
  DEFAULT_USER_PROFILE,
} from './data/seedData';
import {
  api,
  ApiError,
  connectRealtimeSocket,
  setAccessToken,
  type InvitePreviewResponse,
  type RealtimeEvent,
} from './services/api';
import { syncUserToFirestore } from './firebase';
import { playMessagePop } from './utils/sound';
import { BrandLogo } from './components/BrandLogo';
import { NavRail } from './components/NavRail';
import { ConversationList } from './components/ConversationList';
import { ChatWindow } from './components/ChatWindow';
import { RightDrawer } from './components/RightDrawer';
import { CallsPanel } from './components/CallsPanel';
import { ContactsPanel } from './components/ContactsPanel';
import { AssistantPanel } from './components/AssistantPanel';
import { AdminPanel } from './components/AdminPanel';
import {
  ChannelsSidebar,
  SettingsSidebar,
  StarredSidebar,
  StatusSidebar,
  StatusViewerModal,
} from './components/SecondaryViews';
import {
  CallOverlay,
  ConfirmActionModal,
  ForwardMessageModal,
  MediaLightbox,
  NewChatModal,
  PollModal,
  QrLockModal,
} from './components/Modals';
import { OnboardingFlow, type OnboardingStep } from './components/OnboardingFlow';
import { OfflineIndicator } from './components/PWAInstallBanner';
import { ApproveQrDeviceModal, ReauthModal } from './components/QrDeviceLinkFlow';

const PENDING_INVITE_STORAGE_KEY = 'masolo_pending_invite';

function readInitialPendingInvite(): { handle: string; qrToken?: string } | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const urlInvite = params.get('invite')?.trim();
  const urlToken = params.get('k')?.trim() || undefined;
  if (urlInvite) {
    const entry = { handle: urlInvite, qrToken: urlToken };
    try {
      window.sessionStorage.setItem(PENDING_INVITE_STORAGE_KEY, JSON.stringify(entry));
    } catch {
      // ignore storage errors
    }
    return entry;
  }
  try {
    const saved = window.sessionStorage.getItem(PENDING_INVITE_STORAGE_KEY);
    if (!saved) return null;
    const parsed = JSON.parse(saved) as { handle?: string; qrToken?: string };
    if (parsed?.handle && typeof parsed.handle === 'string') {
      return {
        handle: parsed.handle,
        qrToken: typeof parsed.qrToken === 'string' ? parsed.qrToken : undefined,
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export default function App() {
  const [authState, setAuthState] = useState<'loading' | 'unauthenticated' | 'onboarding' | 'ready'>(
    'loading'
  );
  const [onboardingInitialStep, setOnboardingInitialStep] = useState<OnboardingStep>('welcome');
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [invitePreview, setInvitePreview] = useState<InvitePreviewResponse['inviter'] | null>(null);

  const [userProfile, setUserProfile] = useState<UserProfile>(DEFAULT_USER_PROFILE);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [contacts, setContacts] = useState<Participant[]>([]);
  const [statuses, setStatuses] = useState<StatusUpdate[]>([]);
  const [channels, setChannels] = useState<ChannelItem[]>(() => createInitialChannels());
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [sessions, setSessions] = useState<ConnectedSession[]>([]);
  const [securityEvents, setSecurityEvents] = useState<SecurityEventItem[]>([]);

  const [activeSection, setActiveSection] = useState<RailSection>('chats');
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [mobileShowThread, setMobileShowThread] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [chatFilter, setChatFilter] = useState<ChatFilter>('all');
  const [rightDrawerMode, setRightDrawerMode] = useState<'info' | 'search' | null>(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const [typingIds, setTypingIds] = useState<string[]>([]);
  const [translatingMessageIds, setTranslatingMessageIds] = useState<string[]>([]);
  const [transcribingMessageIds, setTranscribingMessageIds] = useState<string[]>([]);
  const [translationErrors, setTranslationErrors] = useState<Record<string, string>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [outboxQueue, setOutboxQueue] = useState<OutboxMessageItem[]>([]);
  const [liveToast, setLiveToast] = useState<{
    title: string;
    body: string;
    conversationId?: string;
  } | null>(null);

  const translationErrorsRef = useRef<Record<string, string>>({});
  const inFlightTranslationKeysRef = useRef<Set<string>>(new Set());
  const activeConversationIdRef = useRef<string | null>(null);
  const settingsRef = useRef<AppSettings>(settings);
  const isLoggingOutRef = useRef(false);
  const outboxQueueRef = useRef<OutboxMessageItem[]>([]);
  const flushingOutboxRef = useRef(false);
  const wsHandleRef = useRef<ReturnType<typeof connectRealtimeSocket> | null>(null);
  const currentSessionIdRef = useRef<string | null>(null);
  const pendingInviteRef = useRef<{ handle: string; qrToken?: string } | null>(
    readInitialPendingInvite()
  );

  useEffect(() => {
    const pending = pendingInviteRef.current;
    if (!pending?.handle) return;
    let cancelled = false;
    api
      .getInvitePreview(pending.handle, pending.qrToken)
      .then((res) => {
        if (!cancelled && res.valid && res.inviter) {
          setInvitePreview(res.inviter);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const handleInviteResolved = useCallback((handle: string, qrToken?: string) => {
    const entry = { handle, qrToken };
    pendingInviteRef.current = entry;
    try {
      window.sessionStorage.setItem(PENDING_INVITE_STORAGE_KEY, JSON.stringify(entry));
    } catch {
      // ignore storage errors
    }
    void api
      .getInvitePreview(handle, qrToken)
      .then((res) => {
        if (res.valid && res.inviter) {
          setInvitePreview(res.inviter);
        }
      })
      .catch(() => {});
  }, []);

  // Modals & Overlays
  const [newChatModal, setNewChatModal] = useState<'direct' | 'group' | null>(null);
  const [pollModalOpen, setPollModalOpen] = useState(false);
  const [activeStatusModal, setActiveStatusModal] = useState<StatusUpdate | null>(null);
  const [activeCall, setActiveCall] = useState<CallRecord | null>(null);
  const [incomingCall, setIncomingCall] = useState<CallRecord | null>(null);
  const [latestRtcSignal, setLatestRtcSignal] = useState<RealtimeEvent | null>(null);
  const [lightboxMedia, setLightboxMedia] = useState<{
    url: string;
    caption?: string;
    kind?: 'image' | 'video';
  } | null>(null);
  const [qrLockOpen, setQrLockOpen] = useState(false);
  const [forwardModalMessage, setForwardModalMessage] = useState<Message | null>(null);
  const [deleteChoiceMessage, setDeleteChoiceMessage] = useState<Message | null>(null);
  const [deleteAccountConfirmOpen, setDeleteAccountConfirmOpen] = useState(false);
  const [approveQrState, setApproveQrState] = useState<{
    preview: DeviceLinkRequestPreview;
    secret: string;
  } | null>(null);
  const [reauthState, setReauthState] = useState<{
    reason: string;
    retryAction: () => Promise<void>;
  } | null>(null);

  const activeCallRef = useRef<CallRecord | null>(null);

  useEffect(() => {
    translationErrorsRef.current = translationErrors;
  }, [translationErrors]);

  useEffect(() => {
    activeConversationIdRef.current = activeConversationId;
  }, [activeConversationId]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    outboxQueueRef.current = outboxQueue;
    if (authState === 'ready' && userProfile.id) {
      saveOutboxToStorage(userProfile.id, outboxQueue);
    }
  }, [outboxQueue, authState, userProfile.id]);

  useEffect(() => {
    if (authState === 'ready' && userProfile.id) {
      saveDraftsToStorage(userProfile.id, drafts);
    }
  }, [drafts, authState, userProfile.id]);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  useEffect(() => {
    setTranslationErrors({});
  }, [settings.translationTargetLang]);

  const hydrateWorkspace = useCallback(async () => {
    const [wsData, sessData, secData] = await Promise.all([
      api.fetchWorkspace(),
      api.fetchSessions(),
      api.fetchSecurityEvents().catch(() => ({ events: [] as SecurityEventItem[] })),
    ]);
    setUserProfile(wsData.user);
    setContacts(wsData.contacts);
    setStatuses(wsData.statuses);
    setChannels(wsData.channels);
    setCalls(wsData.calls ?? []);
    setSettings(wsData.settings);
    setSessions(sessData.sessions);
    setSecurityEvents(secData.events);
    void syncUserToFirestore(wsData.user).catch(() => {});

    const savedDrafts = loadDraftsFromStorage(wsData.user.id);
    setDrafts(savedDrafts);

    const savedOutbox = loadOutboxFromStorage(wsData.user.id);
    setOutboxQueue(savedOutbox);

    // Merge any pending offline outbox messages into hydrated conversations
    const mergedConvs = wsData.conversations.map((conv) => {
      const pendingForConv = savedOutbox
        .filter((item) => item.conversationId === conv.id)
        .map<Message>((item) => ({
          id: item.localId,
          pendingOfflineId: item.localId,
          conversationId: item.conversationId,
          senderId: 'me',
          senderName: wsData.user.name,
          kind: item.payload.kind ?? 'text',
          text: item.payload.text,
          timestamp: item.createdAt,
          status: 'pending',
          reactions: [],
          replyTo: item.payload.replyTo,
          attachment: item.payload.attachment,
          poll: item.payload.poll,
        }));
      return pendingForConv.length > 0
        ? { ...conv, messages: [...conv.messages, ...pendingForConv] }
        : conv;
    });
    setConversations(mergedConvs);

    setActiveConversationId((curr) => {
      if (curr && mergedConvs.some((c) => c.id === curr)) return curr;
      const sorted = filterConversations(mergedConvs, {
        query: '',
        filter: 'all',
        showArchived: false,
      });
      return sorted[0]?.id ?? mergedConvs.find((c) => !c.archived)?.id ?? null;
    });
  }, []);

  const flushOutbox = useCallback(async () => {
    if (flushingOutboxRef.current || !navigator.onLine) return;
    const items = outboxQueueRef.current;
    if (items.length === 0) return;

    flushingOutboxRef.current = true;
    try {
      for (const item of items) {
        try {
          const res = await api.sendMessage(item.conversationId, item.payload);
          setOutboxQueue((prev) => removeOutboxItem(prev, item.localId));
          setConversations((prev) =>
            prev.map((c) => {
              if (c.id !== item.conversationId) return c;
              const withoutPending = c.messages.filter(
                (m) => m.pendingOfflineId !== item.localId && m.id !== item.localId
              );
              const alreadyAdded = withoutPending.some((m) => m.id === res.message.id);
              return {
                ...c,
                messages: alreadyAdded ? withoutPending : [...withoutPending, res.message],
              };
            })
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Erreur réseau';
          setOutboxQueue((prev) => markOutboxFailed(prev, item.localId, msg));
          if (!navigator.onLine) break;
        }
      }
    } finally {
      flushingOutboxRef.current = false;
    }
  }, []);

  // Restore existing HttpOnly session on boot
  useEffect(() => {
    let cancelled = false;
    api
      .fetchSession()
      .then(async (session) => {
        if (cancelled) return;
        if (!session) {
          setOnboardingInitialStep('welcome');
          setAuthState('unauthenticated');
          return;
        }
        setUserProfile(session.user);
        if (session.requiresOnboarding) {
          setOnboardingInitialStep('profile');
          setAuthState('onboarding');
          return;
        }
        await hydrateWorkspace();
        if (!cancelled) {
          setAuthState('ready');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOnboardingInitialStep('welcome');
          setAuthState('unauthenticated');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [hydrateWorkspace]);

  // Flush offline outbox when browser regains connectivity
  useEffect(() => {
    if (authState !== 'ready') return;
    const handleOnline = () => {
      void flushOutbox();
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [authState, flushOutbox]);

  // Connect real-time WebSocket when authenticated & ready
  useEffect(() => {
    if (authState !== 'ready') return;

    const socket = connectRealtimeSocket((ev) => {
      if (ev.type === 'connected') {
        currentSessionIdRef.current = ev.sessionId;
        void flushOutbox();
        return;
      }

      if (ev.type === 'session:revoked') {
        const selfLogout = isLoggingOutRef.current;
        isLoggingOutRef.current = false;
        currentSessionIdRef.current = null;
        setAccessToken(null);
        setConversations([]);
        setContacts([]);
        setCalls([]);
        setSessions([]);
        setSecurityEvents([]);
        setActiveConversationId(null);
        if (!selfLogout) {
          setSessionNotice('Votre session a été déconnectée à distance depuis un autre appareil.');
        }
        setOnboardingInitialStep('welcome');
        setAuthState('unauthenticated');
        return;
      }

      if (ev.type === 'sessions:sync') {
        setSessions((prev) => {
          const currentId = currentSessionIdRef.current ?? prev.find((p) => p.isCurrent)?.id;
          return ev.sessions.map((s) => ({
            ...s,
            isCurrent: currentId ? s.id === currentId : s.isCurrent,
          }));
        });
        return;
      }

      if (ev.type === 'security:alert') {
        setSecurityEvents((prev) =>
          [ev.event, ...prev.filter((e) => e.id !== ev.event.id)].slice(0, 25)
        );
        setLiveToast({
          title: 'Sécurité MasoloApp',
          body: ev.event.summary,
        });
        return;
      }

      if (ev.type === 'message:new') {
        if (ev.message.senderId !== 'me') {
          playMessagePop('receive', settingsRef.current.soundEnabled);
          if (
            typeof document !== 'undefined' &&
            document.hidden &&
            typeof Notification !== 'undefined' &&
            Notification.permission === 'granted'
          ) {
            try {
              new Notification(ev.message.senderName || 'MasoloApp', {
                body: ev.message.text || 'Nouveau message reçu sur MasoloApp',
              });
            } catch {
              // ignore browser notification restrictions
            }
          }
        }
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === ev.conversationId);
          if (!exists) return prev;
          return prev.map((c) => {
            if (c.id !== ev.conversationId) return c;
            if (c.messages.some((m) => m.id === ev.message.id)) return c;
            const isActive = activeConversationIdRef.current === ev.conversationId;
            return {
              ...c,
              messages: [...c.messages, ev.message],
              unreadCount:
                ev.message.senderId !== 'me' && !isActive ? c.unreadCount + 1 : c.unreadCount,
            };
          });
        });
        return;
      }

      if (ev.type === 'message:update') {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === ev.conversationId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === ev.message.id
                      ? { ...ev.message, translation: m.translation, starred: m.starred }
                      : m
                  ),
                }
              : c
          )
        );
        return;
      }

      if (ev.type === 'message:deleted') {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === ev.conversationId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === ev.messageId
                      ? { ...m, deleted: true, reactions: [], starred: false }
                      : m
                  ),
                }
              : c
          )
        );
        return;
      }

      if (ev.type === 'message:hidden') {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === ev.conversationId
              ? {
                  ...c,
                  messages: c.messages.filter((m) => m.id !== ev.messageId),
                }
              : c
          )
        );
        return;
      }

      if (ev.type === 'conversation:sync') {
        setConversations((prev) => {
          const idx = prev.findIndex((c) => c.id === ev.conversation.id);
          if (idx === -1) return [ev.conversation, ...prev];
          const copy = [...prev];
          const oldMsgMap = new Map(copy[idx].messages.map((m) => [m.id, m.translation]));
          copy[idx] = {
            ...ev.conversation,
            messages: ev.conversation.messages.map((m) => ({
              ...m,
              translation: m.translation ?? oldMsgMap.get(m.id),
            })),
          };
          return copy;
        });
        return;
      }

      if (ev.type === 'conversation:deleted') {
        setConversations((prev) => prev.filter((c) => c.id !== ev.conversationId));
        if (activeConversationIdRef.current === ev.conversationId) {
          setActiveConversationId(null);
          setRightDrawerMode(null);
        }
        return;
      }

      if (ev.type === 'typing') {
        setTypingIds((prev) => {
          if (ev.isTyping) {
            return prev.includes(ev.conversationId) ? prev : [...prev, ev.conversationId];
          }
          return prev.filter((id) => id !== ev.conversationId);
        });
        return;
      }

      if (ev.type === 'notification') {
        if (activeConversationIdRef.current !== ev.conversationId) {
          setLiveToast({
            title: ev.title,
            body: ev.body,
            conversationId: ev.conversationId,
          });
          window.setTimeout(() => {
            setLiveToast((curr) =>
              curr?.conversationId === ev.conversationId ? null : curr
            );
          }, 4200);
        }
        return;
      }

      if (ev.type === 'profile:updated') {
        setUserProfile(ev.user);
        return;
      }

      if (ev.type === 'preferences:updated') {
        setSettings(ev.settings);
        setChannels(ev.channels);
        return;
      }

      if (ev.type === 'contacts:sync') {
        setContacts(ev.contacts);
        return;
      }

      if (ev.type === 'call:incoming') {
        setCalls((prev) => [ev.call, ...prev.filter((c) => c.id !== ev.call.id)]);
        if (!activeCallRef.current) {
          setIncomingCall(ev.call);
        }
        return;
      }

      if (ev.type === 'call:state') {
        setCalls((prev) =>
          prev.map((c) =>
            c.id === ev.callId ? { ...c, status: ev.status, durationSec: ev.durationSec } : c
          )
        );
        setActiveCall((curr) =>
          curr && curr.id === ev.callId
            ? ev.status === 'completed' || ev.status === 'rejected' || ev.status === 'missed'
              ? null
              : { ...curr, status: ev.status, durationSec: ev.durationSec }
            : curr
        );
        if (
          ev.status === 'completed' ||
          ev.status === 'rejected' ||
          ev.status === 'missed'
        ) {
          setIncomingCall((curr) => (curr?.id === ev.callId ? null : curr));
        }
        return;
      }

      if (
        ev.type === 'webrtc:offer' ||
        ev.type === 'webrtc:answer' ||
        ev.type === 'webrtc:ice'
      ) {
        setLatestRtcSignal(ev);
      }
    });

    wsHandleRef.current = socket;

    return () => {
      wsHandleRef.current = null;
      socket.close();
    };
  }, [authState, flushOutbox]);

  // Refresh connected sessions & security events when opening Settings
  useEffect(() => {
    if (authState === 'ready' && activeSection === 'settings') {
      api
        .fetchSessions()
        .then((res) => setSessions(res.sessions))
        .catch(() => {});
      api
        .fetchSecurityEvents()
        .then((res) => setSecurityEvents(res.events))
        .catch(() => {});
    }
  }, [authState, activeSection]);

  // Periodically renew active session expiry & inspect ?link= QR URLs
  useEffect(() => {
    if (authState !== 'ready') return;
    const params = new URLSearchParams(window.location.search);
    const linkId = params.get('link')?.trim();
    const secret = params.get('s')?.trim();
    if (linkId && secret) {
      api
        .inspectDeviceLink(linkId, secret)
        .then((preview) => setApproveQrState({ preview, secret }))
        .catch(() => {});
      params.delete('link');
      params.delete('s');
      const nextQs = params.toString();
      const nextUrl = `${window.location.pathname}${nextQs ? `?${nextQs}` : ''}`;
      window.history.replaceState({}, '', nextUrl);
    }

    const timer = window.setInterval(() => {
      void api.refreshSession().catch(() => {});
    }, 25 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [authState]);

  // Apply .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (reauthState) {
          setReauthState(null);
        } else if (approveQrState) {
          setApproveQrState(null);
        } else if (lightboxMedia) {
          setLightboxMedia(null);
        } else if (deleteChoiceMessage) {
          setDeleteChoiceMessage(null);
        } else if (forwardModalMessage) {
          setForwardModalMessage(null);
        } else if (deleteAccountConfirmOpen) {
          setDeleteAccountConfirmOpen(false);
        } else if (activeStatusModal) {
          setActiveStatusModal(null);
        } else if (newChatModal) {
          setNewChatModal(null);
        } else if (pollModalOpen) {
          setPollModalOpen(false);
        } else if (qrLockOpen) {
          setQrLockOpen(false);
        } else if (mobileMenuOpen) {
          setMobileMenuOpen(false);
        } else if (rightDrawerMode) {
          setRightDrawerMode(null);
        } else if (activeConversationId) {
          setActiveConversationId(null);
          setMobileShowThread(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    reauthState,
    approveQrState,
    lightboxMedia,
    deleteChoiceMessage,
    forwardModalMessage,
    deleteAccountConfirmOpen,
    activeStatusModal,
    newChatModal,
    pollModalOpen,
    qrLockOpen,
    mobileMenuOpen,
    rightDrawerMode,
    activeConversationId,
  ]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId]
  );

  const visibleConversations = useMemo(
    () =>
      filterConversations(conversations, {
        query: searchQuery,
        filter: chatFilter,
        showArchived: activeSection === 'archived',
      }),
    [conversations, searchQuery, chatFilter, activeSection]
  );

  const totalUnread = useMemo(() => getTotalUnreadCount(conversations), [conversations]);
  const starredEntries = useMemo(() => getStarredMessages(conversations), [conversations]);
  const archivedCount = useMemo(
    () => conversations.filter((c) => c.archived).length,
    [conversations]
  );
  const unviewedStatuses = useMemo(
    () => statuses.filter((s) => s.authorId !== 'me' && !s.viewed).length,
    [statuses]
  );
  const missedCallsCount = useMemo(
    () => calls.filter((c) => c.status === 'missed').length,
    [calls]
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (authState === 'ready' && totalUnread > 0) {
      document.title = `(${totalUnread}) MasoloApp — Messagerie`;
    } else {
      document.title = 'MasoloApp — Les échanges qui nous rapprochent';
    }
  }, [authState, totalUnread]);

  const handleSelectConversation = useCallback((id: string) => {
    setActiveConversationId(id);
    setMobileShowThread(true);
    setHighlightedMessageId(null);
    setActiveSection((prev) =>
      prev === 'assistant' || prev === 'admin' ? 'chats' : prev
    );
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c))
    );
    void api.updateConversationState(id, { unreadCount: 0 }).catch(() => {});
  }, []);

  const handleSelectSection = useCallback((section: RailSection) => {
    setActiveSection(section);
    setMobileMenuOpen(false);
    if (section === 'assistant' || section === 'admin') {
      setMobileShowThread(true);
    } else {
      setMobileShowThread(false);
    }
    if (section === 'settings') {
      void api
        .fetchSessions()
        .then((res) => setSessions(res.sessions))
        .catch(() => {});
    }
    if (section === 'calls') {
      void api
        .fetchCalls()
        .then((res) => setCalls(res.calls))
        .catch(() => {});
    }
  }, []);

  const handleUpdateSettings = useCallback((updates: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...updates };
      void api.updatePreferences({ settings: next }).catch(() => {});
      return next;
    });
  }, []);

  const handleDraftChange = useCallback((conversationId: string, text: string) => {
    setDrafts((prev) => {
      if ((prev[conversationId] ?? '') === text) return prev;
      const next = { ...prev };
      if (!text) {
        delete next[conversationId];
      } else {
        next[conversationId] = text;
      }
      return next;
    });
  }, []);

  const handleSendMessage = useCallback(
    async (payload: {
      text: string;
      kind?: Message['kind'];
      replyTo?: Message['replyTo'];
      attachment?: Message['attachment'];
      poll?: Message['poll'];
    }) => {
      if (!activeConversationId) return;
      const targetId = activeConversationId;

      let attachmentToSend = payload.attachment;
      if (attachmentToSend?.url?.startsWith('data:')) {
        try {
          const uploaded = await api.uploadMedia(
            attachmentToSend.url,
            attachmentToSend.fileName || attachmentToSend.caption || 'media-masoloapp'
          );
          attachmentToSend = {
            ...attachmentToSend,
            url: uploaded.url,
            mimeType: uploaded.mimeType,
          };
        } catch {
          // fallback if offline
        }
      }

      playMessagePop('send', settings.soundEnabled);

      const finalPayload = {
        ...payload,
        attachment: attachmentToSend,
      };

      const queueOffline = () => {
        const localId = `offline-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const outboxItem: OutboxMessageItem = {
          localId,
          conversationId: targetId,
          payload: finalPayload,
          createdAt: Date.now(),
          attempts: 0,
        };
        setOutboxQueue((prev) => enqueueOutboxItem(prev, outboxItem));
        const pendingMsg: Message = {
          id: localId,
          pendingOfflineId: localId,
          conversationId: targetId,
          senderId: 'me',
          senderName: userProfile.name,
          kind: finalPayload.kind ?? 'text',
          text: finalPayload.text,
          timestamp: outboxItem.createdAt,
          status: 'pending',
          reactions: [],
          replyTo: finalPayload.replyTo,
          attachment: finalPayload.attachment,
          poll: finalPayload.poll,
          mentions: extractMentions(finalPayload.text),
        };
        setConversations((prev) =>
          prev.map((c) =>
            c.id === targetId
              ? { ...c, messages: [...c.messages, pendingMsg], unreadCount: 0 }
              : c
          )
        );
        setLiveToast({
          title: 'Hors ligne',
          body: 'Message mis en file d’attente et envoyé automatiquement au retour de la connexion.',
        });
      };

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        queueOffline();
        return;
      }

      try {
        const res = await api.sendMessage(targetId, finalPayload);
        setConversations((prev) =>
          prev.map((c) => {
            if (c.id !== targetId) return c;
            if (c.messages.some((m) => m.id === res.message.id)) {
              return { ...c, unreadCount: 0 };
            }
            return {
              ...c,
              messages: [...c.messages, res.message],
              unreadCount: 0,
            };
          })
        );
      } catch (err) {
        if (err instanceof TypeError) {
          queueOffline();
          return;
        }
        setLiveToast({
          title: 'Envoi impossible',
          body: err instanceof Error ? err.message : 'Erreur lors de l’envoi du message.',
        });
      }
    },
    [activeConversationId, settings.soundEnabled, userProfile.name]
  );

  const handleEditMessage = useCallback(
    async (messageId: string, newText: string) => {
      if (!activeConversationId) return;
      const targetConvId = activeConversationId;
      setConversations((prev) =>
        prev.map((c) =>
          c.id === targetConvId
            ? { ...c, messages: editMessageInList(c.messages, messageId, newText) }
            : c
        )
      );
      try {
        const res = await api.editMessage(messageId, newText);
        setConversations((prev) =>
          prev.map((c) =>
            c.id === targetConvId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === messageId
                      ? { ...res.message, translation: m.translation, starred: m.starred }
                      : m
                  ),
                }
              : c
          )
        );
      } catch (err) {
        setLiveToast({
          title: 'Modification impossible',
          body: err instanceof Error ? err.message : 'Échec de modification.',
        });
      }
    },
    [activeConversationId]
  );

  const handleForwardMessage = useCallback(
    async (targetConversationId: string) => {
      if (!forwardModalMessage) return;
      const sourceMsg = forwardModalMessage;
      setForwardModalMessage(null);
      try {
        const res = await api.forwardMessage(sourceMsg.id, targetConversationId);
        setConversations((prev) =>
          prev.map((c) => {
            if (c.id !== targetConversationId) return c;
            if (c.messages.some((m) => m.id === res.message.id)) return c;
            return { ...c, messages: [...c.messages, res.message] };
          })
        );
        setLiveToast({
          title: 'Message transféré',
          body: 'Le message a bien été transféré.',
          conversationId: targetConversationId,
        });
      } catch (err) {
        setLiveToast({
          title: 'Transfert impossible',
          body: err instanceof Error ? err.message : 'Erreur lors du transfert.',
        });
      }
    },
    [forwardModalMessage]
  );

  const handlePinMessage = useCallback(
    (messageId: string) => {
      if (!activeConversationId) return;
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversationId ? { ...c, pinnedMessageId: messageId } : c
        )
      );
      void api
        .updateConversationState(activeConversationId, { pinnedMessageId: messageId })
        .catch(() => {});
    },
    [activeConversationId]
  );

  const handleUnpinMessage = useCallback((conversationId: string) => {
    setConversations((prev) =>
      prev.map((c) =>
        c.id === conversationId ? { ...c, pinnedMessageId: null } : c
      )
    );
    void api
      .updateConversationState(conversationId, { pinnedMessageId: null })
      .catch(() => {});
  }, []);

  const handleUpdateEphemeral = useCallback((conversationId: string, seconds: number) => {
    setConversations((prev) =>
      prev.map((c) =>
        c.id === conversationId ? { ...c, ephemeralSeconds: seconds } : c
      )
    );
    void api
      .updateConversationState(conversationId, { ephemeralSeconds: seconds })
      .catch(() => {});
  }, []);

  const handleToggleReaction = useCallback(
    (messageId: string, emoji: string) => {
      if (!activeConversationId) return;
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversationId
            ? { ...c, messages: toggleMessageReaction(c.messages, messageId, emoji, 'me') }
            : c
        )
      );
      void api.toggleReaction(messageId, emoji).catch(() => {});
    },
    [activeConversationId]
  );

  const handleToggleStar = useCallback(
    (messageId: string) => {
      if (!activeConversationId) return;
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversationId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === messageId ? { ...m, starred: !m.starred } : m
                ),
              }
            : c
        )
      );
      void api.toggleStar(messageId).catch(() => {});
    },
    [activeConversationId]
  );

  const handleConfirmDeleteMessage = useCallback(
    (mode: 'self' | 'all') => {
      if (!deleteChoiceMessage || !activeConversationId) return;
      const msgId = deleteChoiceMessage.id;
      const convId = activeConversationId;
      setDeleteChoiceMessage(null);

      if (mode === 'self') {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? { ...c, messages: c.messages.filter((m) => m.id !== msgId) }
              : c
          )
        );
      } else {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === msgId ? { ...m, deleted: true, reactions: [], starred: false } : m
                  ),
                }
              : c
          )
        );
      }

      if (!msgId.startsWith('offline-')) {
        void api.deleteMessage(msgId, mode).catch(() => {});
      } else {
        setOutboxQueue((prev) => removeOutboxItem(prev, msgId));
      }
    },
    [deleteChoiceMessage, activeConversationId]
  );

  const handleVotePoll = useCallback(
    (messageId: string, optionId: string) => {
      if (!activeConversationId) return;
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversationId
            ? { ...c, messages: voteInPoll(c.messages, messageId, optionId, 'me') }
            : c
        )
      );
      void api.votePoll(messageId, optionId).catch(() => {});
    },
    [activeConversationId]
  );

  const handleTranscribeVoice = useCallback(
    async (messageId: string) => {
      if (!activeConversationId) return;
      const conv = conversations.find((c) => c.id === activeConversationId);
      const msg = conv?.messages.find((m) => m.id === messageId);
      if (!msg) return;

      setTranscribingMessageIds((prev) =>
        prev.includes(messageId) ? prev : [...prev, messageId]
      );
      try {
        const res = await api.aiTranscribe({
          messageId: msg.id,
          audioUrl: msg.attachment?.url,
        });
        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeConversationId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === messageId
                      ? {
                          ...m,
                          attachment: {
                            ...m.attachment,
                            transcription: res.transcription,
                          },
                        }
                      : m
                  ),
                }
              : c
          )
        );
      } catch (err) {
        setLiveToast({
          title: 'Transcription indisponible',
          body: err instanceof Error ? err.message : 'Échec de transcription audio.',
        });
      } finally {
        setTranscribingMessageIds((prev) => prev.filter((id) => id !== messageId));
      }
    },
    [activeConversationId, conversations]
  );

  const translateMessage = useCallback(
    async (conversationId: string, message: Message, targetLang: TargetLanguage) => {
      const sourceText = getTranslatableText(message);
      if (!sourceText) return;

      const flightKey = `${message.id}:${targetLang}`;
      if (inFlightTranslationKeysRef.current.has(flightKey)) return;
      inFlightTranslationKeysRef.current.add(flightKey);

      setTranslatingMessageIds((prev) =>
        prev.includes(message.id) ? prev : [...prev, message.id]
      );
      setTranslationErrors((prev) => {
        if (!prev[message.id]) return prev;
        const copy = { ...prev };
        delete copy[message.id];
        return copy;
      });

      try {
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 18000);
        let res: Response;
        try {
          res = await fetch('/api/translate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: sourceText,
              targetLanguage: targetLang,
            }),
            signal: controller.signal,
          });
        } finally {
          window.clearTimeout(timeoutId);
        }

        const rawBody = await res.text();
        let data: {
          translatedText?: string;
          detectedLanguage?: string;
          targetLanguage?: TargetLanguage;
          error?: string;
        } = {};
        if (rawBody) {
          try {
            data = JSON.parse(rawBody) as typeof data;
          } catch {
            data = {};
          }
        }

        if (!res.ok || !data.translatedText) {
          throw new Error(data.error || 'Échec de la traduction.');
        }

        setConversations((prev) =>
          prev.map((c) =>
            c.id === conversationId
              ? {
                  ...c,
                  messages: applyMessageTranslation(c.messages, message.id, {
                    targetLanguage: data.targetLanguage ?? targetLang,
                    detectedLanguage: data.detectedLanguage ?? 'détectée',
                    translatedText: data.translatedText!,
                  }),
                }
              : c
          )
        );
      } catch (err) {
        const messageText =
          err instanceof Error && err.name === 'AbortError'
            ? 'Délai dépassé lors de la traduction. Veuillez réessayer.'
            : err instanceof Error
              ? err.message
              : 'Erreur réseau lors de la traduction.';
        setTranslationErrors((prev) => ({
          ...prev,
          [message.id]: messageText,
        }));
      } finally {
        inFlightTranslationKeysRef.current.delete(flightKey);
        setTranslatingMessageIds((prev) => prev.filter((id) => id !== message.id));
      }
    },
    []
  );

  const translateMessagesBatch = useCallback(
    async (conversationId: string, messages: Message[], targetLang: TargetLanguage) => {
      const items = messages
        .map((m) => ({ id: m.id, text: getTranslatableText(m) }))
        .filter((item) => item.text.length > 0)
        .filter((item) => !inFlightTranslationKeysRef.current.has(`${item.id}:${targetLang}`));

      if (items.length === 0) return;
      if (items.length === 1) {
        const single = messages.find((m) => m.id === items[0].id);
        if (single) {
          await translateMessage(conversationId, single, targetLang);
        }
        return;
      }

      const ids = items.map((i) => i.id);
      ids.forEach((id) => inFlightTranslationKeysRef.current.add(`${id}:${targetLang}`));
      setTranslatingMessageIds((prev) => Array.from(new Set([...prev, ...ids])));
      setTranslationErrors((prev) => {
        const copy = { ...prev };
        ids.forEach((id) => {
          delete copy[id];
        });
        return copy;
      });

      try {
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 22000);
        let res: Response;
        try {
          res = await fetch('/api/translate/batch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items, targetLanguage: targetLang }),
            signal: controller.signal,
          });
        } finally {
          window.clearTimeout(timeoutId);
        }

        const rawBody = await res.text();
        let data: {
          translations?: Array<{
            id: string;
            detectedLanguage: string;
            translatedText: string;
            targetLanguage: TargetLanguage;
          }>;
          error?: string;
        } = {};
        if (rawBody) {
          try {
            data = JSON.parse(rawBody) as typeof data;
          } catch {
            data = {};
          }
        }

        if (!res.ok || !Array.isArray(data.translations) || data.translations.length === 0) {
          throw new Error(data.error || 'Échec de la traduction.');
        }

        const map: Record<
          string,
          { targetLanguage: TargetLanguage; detectedLanguage: string; translatedText: string }
        > = {};
        data.translations.forEach((entry) => {
          map[entry.id] = {
            targetLanguage: entry.targetLanguage ?? targetLang,
            detectedLanguage: entry.detectedLanguage ?? 'détectée',
            translatedText: entry.translatedText,
          };
        });

        setConversations((prev) =>
          prev.map((c) =>
            c.id === conversationId
              ? { ...c, messages: applyMessageTranslations(c.messages, map) }
              : c
          )
        );
      } catch (err) {
        const messageText =
          err instanceof Error && err.name === 'AbortError'
            ? 'Délai dépassé lors de la traduction. Veuillez réessayer.'
            : err instanceof Error
              ? err.message
              : 'Erreur réseau lors de la traduction.';
        setTranslationErrors((prev) => {
          const next = { ...prev };
          ids.forEach((id) => {
            next[id] = messageText;
          });
          return next;
        });
      } finally {
        ids.forEach((id) => inFlightTranslationKeysRef.current.delete(`${id}:${targetLang}`));
        setTranslatingMessageIds((prev) => prev.filter((id) => !ids.includes(id)));
      }
    },
    [translateMessage]
  );

  // Real-time auto-translation queue for incoming messages in the active conversation
  useEffect(() => {
    if (authState !== 'ready' || !settings.autoTranslateIncoming || !activeConversation) return;
    if (translatingMessageIds.length > 0) return;

    const pending = activeConversation.messages.filter(
      (m) =>
        !translationErrorsRef.current[m.id] &&
        shouldAutoTranslateMessage(m, settings.translationTargetLang)
    );
    if (pending.length === 0) return;

    if (pending.length === 1) {
      void translateMessage(activeConversation.id, pending[0], settings.translationTargetLang);
    } else {
      void translateMessagesBatch(
        activeConversation.id,
        pending.slice(-15),
        settings.translationTargetLang
      );
    }
  }, [
    authState,
    settings.autoTranslateIncoming,
    settings.translationTargetLang,
    activeConversation,
    translatingMessageIds,
    translateMessage,
    translateMessagesBatch,
  ]);

  const handleStartDirectChat = useCallback(
    async (contact: Participant) => {
      try {
        if (!contact.isContact) {
          try {
            const added = await api.addContact({ userId: contact.id });
            setContacts(added.contacts);
          } catch {
            // ignore if contact already saved or restricted
          }
        }
        const res = await api.startDirectChat(contact.id);
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === res.conversation.id);
          return exists
            ? prev.map((c) => (c.id === res.conversation.id ? res.conversation : c))
            : [res.conversation, ...prev];
        });
        setActiveSection('chats');
        handleSelectConversation(res.conversation.id);
        setNewChatModal(null);
      } catch (err) {
        setLiveToast({
          title: 'Action impossible',
          body: err instanceof Error ? err.message : 'Erreur lors de la création du chat.',
        });
      }
    },
    [handleSelectConversation]
  );

  useEffect(() => {
    if (authState !== 'ready') return;
    const pending = pendingInviteRef.current;
    const rawInvite = pending?.handle?.trim();
    if (!rawInvite) return;
    pendingInviteRef.current = null;
    setInvitePreview(null);
    try {
      window.sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    if (
      typeof window !== 'undefined' &&
      (window.location.search.includes('invite=') || window.location.search.includes('k='))
    ) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    const cleanHandle = rawInvite.replace(/^@+/, '');
    if (!cleanHandle || cleanHandle === userProfile.username || cleanHandle === userProfile.id) {
      return;
    }
    void api
      .lookupQrProfile(cleanHandle, pending?.qrToken)
      .then(async (res) => {
        try {
          const added = await api.addContact({ userId: res.user.id });
          setContacts(added.contacts);
        } catch {
          // contact may already exist
        }
        await handleStartDirectChat(res.user);
        setLiveToast({
          title: 'Invitation MasoloApp',
          body: `Discussion ouverte avec ${res.user.name}.`,
        });
      })
      .catch(() => {
        // ignore unknown invite code
      });
  }, [authState, userProfile.id, userProfile.username, handleStartDirectChat]);

  const handleCreateGroup = useCallback(
    async (groupName: string, memberIds: string[]) => {
      try {
        const res = await api.createGroup(groupName, memberIds);
        setConversations((prev) => [res.conversation, ...prev]);
        setActiveSection('chats');
        handleSelectConversation(res.conversation.id);
        setNewChatModal(null);
      } catch (err) {
        setLiveToast({
          title: 'Erreur groupe',
          body: err instanceof Error ? err.message : 'Impossible de créer le groupe.',
        });
      }
    },
    [handleSelectConversation]
  );

  const handleUpdateGroup = useCallback(
    async (
      conversationId: string,
      payload: {
        name?: string;
        about?: string;
        addMemberId?: string;
        removeMemberId?: string;
        promoteMemberId?: string;
        leaveGroup?: boolean;
      }
    ) => {
      try {
        const res = await api.updateGroup(conversationId, payload);
        if (res.left) {
          setConversations((prev) => prev.filter((c) => c.id !== conversationId));
          if (activeConversationId === conversationId) {
            setActiveConversationId(null);
            setRightDrawerMode(null);
            setMobileShowThread(false);
          }
          return;
        }
        if (res.conversation) {
          setConversations((prev) =>
            prev.map((c) => (c.id === conversationId ? res.conversation! : c))
          );
        }
      } catch (err) {
        setLiveToast({
          title: 'Mise à jour du groupe',
          body: err instanceof Error ? err.message : 'Action impossible.',
        });
      }
    },
    [activeConversationId]
  );

  const handleAddContact = useCallback(async (userId: string) => {
    const res = await api.addContact({ userId });
    setContacts(res.contacts);
  }, []);

  const handleToggleBlock = useCallback(async (userId: string, blocked: boolean) => {
    const res = await api.toggleBlockUser(userId, blocked);
    setContacts(res.contacts);
    setConversations((prev) =>
      prev.map((c) => (c.otherUserId === userId ? { ...c, blocked } : c))
    );
  }, []);

  const handleReportUser = useCallback(
    async (userId: string, reason: string, blockToo: boolean) => {
      const res = await api.reportUser(userId, reason, blockToo);
      setContacts(res.contacts);
      if (blockToo) {
        setConversations((prev) =>
          prev.map((c) => (c.otherUserId === userId ? { ...c, blocked: true } : c))
        );
      }
    },
    []
  );

  const handleJumpToMessage = useCallback((conversationId: string, messageId: string) => {
    setActiveSection('chats');
    setActiveConversationId(conversationId);
    setMobileShowThread(true);
    setHighlightedMessageId(messageId);
    window.setTimeout(() => {
      setHighlightedMessageId((curr) => (curr === messageId ? null : curr));
    }, 2600);
  }, []);

  const handleStartCall = useCallback(
    async (conversationId: string, callType: 'audio' | 'video') => {
      try {
        const res = await api.createCall(conversationId, callType);
        setCalls((prev) => [res.call, ...prev]);
        setActiveCall(res.call);
      } catch (err) {
        setLiveToast({
          title: 'Appel impossible',
          body: err instanceof Error ? err.message : 'Erreur lors du lancement de l’appel.',
        });
      }
    },
    []
  );

  const handleAcceptIncomingCall = useCallback(async () => {
    if (!incomingCall) return;
    const target = incomingCall;
    setIncomingCall(null);
    setActiveCall({ ...target, status: 'active' });
    try {
      const res = await api.updateCall(target.id, 'accept');
      if (res.call) {
        setCalls((prev) => prev.map((c) => (c.id === target.id ? res.call! : c)));
      }
    } catch {
      // ignore
    }
  }, [incomingCall]);

  const handleRejectIncomingCall = useCallback(async () => {
    if (!incomingCall) return;
    const target = incomingCall;
    setIncomingCall(null);
    try {
      const res = await api.updateCall(target.id, 'reject');
      if (res.call) {
        setCalls((prev) => prev.map((c) => (c.id === target.id ? res.call! : c)));
      }
    } catch {
      // ignore
    }
  }, [incomingCall]);

  const handleEndCall = useCallback(async () => {
    const target = activeCall;
    setActiveCall(null);
    if (!target) return;
    try {
      const res = await api.updateCall(target.id, 'end');
      if (res.call) {
        setCalls((prev) => prev.map((c) => (c.id === target.id ? res.call! : c)));
      }
    } catch {
      // ignore
    }
  }, [activeCall]);

  const handleLogout = useCallback(async () => {
    isLoggingOutRef.current = true;
    currentSessionIdRef.current = null;
    try {
      await api.logout();
    } finally {
      setConversations([]);
      setContacts([]);
      setCalls([]);
      setSessions([]);
      setSecurityEvents([]);
      setActiveConversationId(null);
      setRightDrawerMode(null);
      setActiveSection('chats');
      setSessionNotice(null);
      setOnboardingInitialStep('welcome');
      setAuthState('unauthenticated');
      window.setTimeout(() => {
        isLoggingOutRef.current = false;
      }, 250);
    }
  }, []);

  const handleDeleteAccount = useCallback(async () => {
    setDeleteAccountConfirmOpen(false);
    isLoggingOutRef.current = true;
    try {
      await api.deleteAccount();
      currentSessionIdRef.current = null;
      setConversations([]);
      setContacts([]);
      setCalls([]);
      setSessions([]);
      setSecurityEvents([]);
      setActiveConversationId(null);
      setRightDrawerMode(null);
      setActiveSection('chats');
      setOnboardingInitialStep('welcome');
      setAuthState('unauthenticated');
    } catch (err) {
      isLoggingOutRef.current = false;
      if (err instanceof ApiError && err.code === 'REAUTH_REQUIRED') {
        setReauthState({
          reason: err.message,
          retryAction: async () => {
            await handleDeleteAccount();
          },
        });
        return;
      }
      setLiveToast({
        title: 'Suppression impossible',
        body: err instanceof Error ? err.message : 'Erreur lors de la suppression du compte.',
      });
    } finally {
      window.setTimeout(() => {
        isLoggingOutRef.current = false;
      }, 250);
    }
  }, []);

  if (authState === 'loading') {
    return (
      <div className="h-screen w-screen bg-[#F3F5F6] dark:bg-[#0B141A] flex flex-col items-center justify-center gap-4 p-6">
        <BrandLogo size={48} showWordmark subtitle="Les échanges qui nous rapprochent" />
        <p className="text-xs font-medium text-[#667085] dark:text-[#8696A0]">
          Connexion sécurisée en cours…
        </p>
      </div>
    );
  }

  if (authState === 'unauthenticated' || authState === 'onboarding') {
    return (
      <div className="relative">
        {sessionNotice && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-[#172B3A] text-white text-xs font-medium shadow-lg flex items-center gap-3">
            <span>{sessionNotice}</span>
            <button
              type="button"
              onClick={() => setSessionNotice(null)}
              aria-label="Fermer l’alerte"
              className="text-white/70 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        <OnboardingFlow
          initialStep={onboardingInitialStep}
          initialUser={authState === 'onboarding' ? userProfile : null}
          initialInvite={invitePreview}
          onInviteResolved={handleInviteResolved}
          onComplete={async (completedUser) => {
            setSessionNotice(null);
            setUserProfile(completedUser);
            await hydrateWorkspace();
            setAuthState('ready');
          }}
          onSwitchAccount={() => {
            void handleLogout();
          }}
        />
        <OfflineIndicator />
      </div>
    );
  }

  const displayedCall = activeCall ?? incomingCall;
  const callConversation = displayedCall
    ? conversations.find((c) => c.id === displayedCall.conversationId) ?? null
    : null;

  const isSidebarConversationMode =
    activeSection === 'chats' ||
    activeSection === 'archived' ||
    activeSection === 'assistant' ||
    activeSection === 'admin';

  const isMobilePreviewMode =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('mode') === 'mobile';

  return (
    <div
      data-mode={isMobilePreviewMode ? 'mobile' : 'web'}
      className="h-screen w-screen overflow-hidden bg-[#E9EEF1] dark:bg-[#0B141A] flex flex-col"
    >
      {/* Real-time Incoming Message Toast */}
      {liveToast && (
        <div
          role="status"
          className="fixed top-4 right-4 z-50 max-w-xs rounded-2xl bg-[#172B3A] dark:bg-[#233138] text-white shadow-xl border border-white/10 p-3.5 flex items-start gap-3"
        >
          <div className="w-8 h-8 rounded-xl bg-[#087F69]/30 text-[#00A884] flex items-center justify-center shrink-0">
            <MessageSquareText className="w-4 h-4" />
          </div>
          <button
            type="button"
            onClick={() => {
              if (liveToast.conversationId) {
                setActiveSection('chats');
                handleSelectConversation(liveToast.conversationId);
              }
              setLiveToast(null);
            }}
            className="flex-1 min-w-0 text-left"
          >
            <div className="text-xs font-semibold truncate">{liveToast.title}</div>
            <div className="text-xs text-white/75 line-clamp-2 mt-0.5">{liveToast.body}</div>
          </button>
          <button
            type="button"
            onClick={() => setLiveToast(null)}
            aria-label="Fermer la notification"
            className="text-white/60 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main 3-Zone Responsive Shell */}
      <div className="flex-1 min-h-0 flex w-full max-w-[1680px] mx-auto bg-white dark:bg-[#111B21] shadow-sm relative">
        {/* Zone 1: Left Navigation Rail (Desktop) */}
        <NavRail
          activeSection={activeSection}
          onSelectSection={handleSelectSection}
          totalUnread={totalUnread}
          unviewedStatuses={unviewedStatuses}
          missedCallsCount={missedCallsCount}
          archivedCount={archivedCount}
          starredCount={starredEntries.length}
          theme={settings.theme}
          onToggleTheme={() =>
            handleUpdateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
          }
          userProfile={userProfile}
        />

        {/* Zone 2: Secondary Sidebar Pane */}
        <aside
          aria-label="Panneau latéral"
          className={`${
            mobileShowThread ? 'hidden md:flex' : 'flex'
          } flex-col w-full md:w-[340px] lg:w-[380px] xl:w-[400px] shrink-0 h-full border-r border-[#E2E8F0] dark:border-[#222E35] relative`}
        >
          <div className="flex-1 min-h-0">
            {isSidebarConversationMode && (
              <ConversationList
                conversations={visibleConversations}
                activeConversationId={activeConversationId}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                filter={chatFilter}
                onFilterChange={setChatFilter}
                showArchived={activeSection === 'archived'}
                onSelectConversation={handleSelectConversation}
                onOpenNewChat={(tab = 'direct') => setNewChatModal(tab)}
                onTogglePin={(id) => {
                  const target = conversations.find((c) => c.id === id);
                  if (!target) return;
                  const nextVal = !target.pinned;
                  setConversations((prev) =>
                    prev.map((c) => (c.id === id ? { ...c, pinned: nextVal } : c))
                  );
                  void api.updateConversationState(id, { pinned: nextVal }).catch(() => {});
                }}
                onToggleFavorite={(id) => {
                  const target = conversations.find((c) => c.id === id);
                  if (!target) return;
                  const nextVal = !target.favorite;
                  setConversations((prev) =>
                    prev.map((c) => (c.id === id ? { ...c, favorite: nextVal } : c))
                  );
                  void api.updateConversationState(id, { favorite: nextVal }).catch(() => {});
                }}
                onToggleUnread={(id) => {
                  const target = conversations.find((c) => c.id === id);
                  if (!target) return;
                  const nextVal = target.unreadCount > 0 ? 0 : 1;
                  setConversations((prev) =>
                    prev.map((c) => (c.id === id ? { ...c, unreadCount: nextVal } : c))
                  );
                  void api.updateConversationState(id, { unreadCount: nextVal }).catch(() => {});
                }}
                onToggleArchive={(id) => {
                  const target = conversations.find((c) => c.id === id);
                  if (!target) return;
                  const nextVal = !target.archived;
                  setConversations((prev) =>
                    prev.map((c) => (c.id === id ? { ...c, archived: nextVal } : c))
                  );
                  if (activeConversationId === id) {
                    setActiveConversationId(null);
                    setRightDrawerMode(null);
                  }
                  void api.updateConversationState(id, { archived: nextVal }).catch(() => {});
                }}
                onDeleteConversation={(id) => {
                  setConversations((prev) => prev.filter((c) => c.id !== id));
                  if (activeConversationId === id) {
                    setActiveConversationId(null);
                    setRightDrawerMode(null);
                  }
                  void api.updateConversationState(id, { deleteForUser: true }).catch(() => {});
                }}
                onOpenQrLock={() => setQrLockOpen(true)}
                typingConversationIds={typingIds}
                drafts={drafts}
              />
            )}

            {activeSection === 'status' && (
              <StatusSidebar
                statuses={statuses}
                userProfile={userProfile}
                onViewStatus={(st) => {
                  setActiveStatusModal(st);
                  setStatuses((prev) =>
                    prev.map((item) => (item.id === st.id ? { ...item, viewed: true } : item))
                  );
                  void api.markStatusViewed(st.id).catch(() => {});
                }}
                onCreateStatus={(text, backgroundColor, imageUrl) => {
                  void api.createStatus(text, backgroundColor, imageUrl).then((res) => {
                    setStatuses((prev) => [res.status, ...prev]);
                  });
                }}
              />
            )}

            {activeSection === 'calls' && (
              <CallsPanel
                calls={calls}
                conversations={conversations}
                onStartCall={(convId, callType) => void handleStartCall(convId, callType)}
              />
            )}

            {activeSection === 'contacts' && (
              <ContactsPanel
                userProfile={userProfile}
                contacts={contacts}
                onStartDirectChat={(contact) => void handleStartDirectChat(contact)}
                onAddContact={handleAddContact}
                onToggleBlock={handleToggleBlock}
              />
            )}

            {activeSection === 'channels' && (
              <ChannelsSidebar
                channels={channels}
                onToggleFollow={(channelId) =>
                  setChannels((prev) => {
                    const next = prev.map((ch) =>
                      ch.id === channelId ? { ...ch, following: !ch.following } : ch
                    );
                    void api.updatePreferences({ channels: next }).catch(() => {});
                    return next;
                  })
                }
                onReactPost={(channelId, postId) =>
                  setChannels((prev) => {
                    const next = prev.map((ch) =>
                      ch.id === channelId
                        ? {
                            ...ch,
                            posts: ch.posts.map((p) =>
                              p.id === postId
                                ? {
                                    ...p,
                                    reacted: !p.reacted,
                                    reactionsCount: p.reacted
                                      ? p.reactionsCount - 1
                                      : p.reactionsCount + 1,
                                  }
                                : p
                            ),
                          }
                        : ch
                    );
                    void api.updatePreferences({ channels: next }).catch(() => {});
                    return next;
                  })
                }
                onCreateChannel={({ name, description, isCommunity }) => {
                  const initials = name
                    .split(' ')
                    .map((w) => w[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase();
                  const newCh: ChannelItem = {
                    id: `ch-${Date.now()}`,
                    name,
                    description,
                    followersLabel: '1 abonné',
                    initials: initials || 'CH',
                    accentColor: '#087F69',
                    verified: false,
                    following: true,
                    isCommunity,
                    posts: [
                      {
                        id: `post-${Date.now()}`,
                        text: `Bienvenue dans ${name} sur MasoloApp !`,
                        timestamp: Date.now(),
                        reactionsCount: 1,
                        reacted: true,
                      },
                    ],
                  };
                  setChannels((prev) => {
                    const next = [newCh, ...prev];
                    void api.updatePreferences({ channels: next }).catch(() => {});
                    return next;
                  });
                }}
                onAddChannelPost={(channelId, text) => {
                  setChannels((prev) => {
                    const next = prev.map((ch) =>
                      ch.id === channelId
                        ? {
                            ...ch,
                            posts: [
                              {
                                id: `post-${Date.now()}`,
                                text,
                                timestamp: Date.now(),
                                reactionsCount: 0,
                                reacted: false,
                              },
                              ...ch.posts,
                            ],
                          }
                        : ch
                    );
                    void api.updatePreferences({ channels: next }).catch(() => {});
                    return next;
                  });
                }}
              />
            )}

            {activeSection === 'starred' && (
              <StarredSidebar
                entries={starredEntries}
                onOpenMessage={(convId, msgId) => handleJumpToMessage(convId, msgId)}
              />
            )}

            {activeSection === 'settings' && (
              <SettingsSidebar
                profile={userProfile}
                settings={settings}
                sessions={sessions}
                securityEvents={securityEvents}
                onUpdateProfile={async (updates) => {
                  const res = await api.updateProfile(updates);
                  setUserProfile(res.user);
                }}
                onProfileSynced={(user) => setUserProfile(user)}
                onUpdateSettings={handleUpdateSettings}
                onRenameSession={async (sessionId, deviceLabel) => {
                  const res = await api.renameSession(sessionId, deviceLabel);
                  setSessions(res.sessions);
                }}
                onRevokeSession={async (sessionId) => {
                  await api.revokeSession(sessionId);
                  setSessions((prev) => prev.filter((s) => s.id !== sessionId));
                }}
                onRevokeOtherSessions={async () => {
                  try {
                    await api.revokeOtherSessions();
                    setSessions((prev) => prev.filter((s) => s.isCurrent));
                  } catch (err) {
                    if (err instanceof ApiError && err.code === 'REAUTH_REQUIRED') {
                      setReauthState({
                        reason: err.message,
                        retryAction: async () => {
                          await api.revokeOtherSessions();
                          setSessions((prev) => prev.filter((s) => s.isCurrent));
                        },
                      });
                      return;
                    }
                    throw err;
                  }
                }}
                onInspectDeviceLink={async (linkId, secret) => {
                  const preview = await api.inspectDeviceLink(linkId, secret);
                  setApproveQrState({ preview, secret });
                }}
                onRequireReauth={(reason, retryAction) =>
                  setReauthState({ reason, retryAction })
                }
                onOpenQrLock={() => setQrLockOpen(true)}
                onLogout={() => void handleLogout()}
                onRequestDeleteAccount={() => setDeleteAccountConfirmOpen(true)}
              />
            )}
          </div>

          {/* Mobile Menu Sheet (compact overlay over sidebar) */}
          {mobileMenuOpen && (
            <div className="md:hidden absolute bottom-14 inset-x-0 z-30 bg-white dark:bg-[#202C33] border-t border-[#E2E8F0] dark:border-[#2A3942] shadow-xl p-3 grid grid-cols-3 gap-2">
              {[
                { id: 'contacts' as const, label: 'Contacts & QR', icon: Users },
                { id: 'channels' as const, label: 'Chaînes', icon: Radio },
                { id: 'starred' as const, label: 'Favoris', icon: Star },
                { id: 'archived' as const, label: 'Archives', icon: Archive },
                { id: 'assistant' as const, label: 'Assistant IA', icon: Sparkles },
                { id: 'settings' as const, label: 'Paramètres', icon: Settings },
                ...(userProfile.role === 'admin'
                  ? [{ id: 'admin' as const, label: 'Admin', icon: ShieldAlert }]
                  : []),
              ].map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectSection(item.id)}
                    className={`min-h-[48px] px-2 py-2 rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
                      active
                        ? 'bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884]'
                        : 'bg-[#F3F5F6] dark:bg-[#111B21] text-[#172B3A] dark:text-[#E9EDEF]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Mobile Bottom Navigation Bar (compact <=15% height, >=44px tap targets) */}
          <nav
            aria-label="Navigation mobile MasoloApp"
            className="md:hidden h-14 shrink-0 bg-[#F3F5F6] dark:bg-[#202C33] border-t border-[#E2E8F0] dark:border-[#222E35] grid grid-cols-4"
          >
            {[
              { id: 'chats' as const, label: 'Discussions', icon: MessageSquareText },
              { id: 'status' as const, label: 'Statuts', icon: CircleDashed },
              { id: 'calls' as const, label: 'Appels', icon: Phone },
            ].map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectSection(item.id)}
                  className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                    active
                      ? 'text-[#087F69] dark:text-[#00A884]'
                      : 'text-[#667085] dark:text-[#AEBAC1]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                mobileMenuOpen
                  ? 'text-[#087F69] dark:text-[#00A884]'
                  : 'text-[#667085] dark:text-[#AEBAC1]'
              }`}
            >
              <Menu className="w-5 h-5" />
              <span>Plus</span>
            </button>
          </nav>
        </aside>

        {/* Zone 3: Active Viewport (Chat, Assistant IA, or Admin Console) */}
        <main
          className={`${
            mobileShowThread ? 'flex' : 'hidden md:flex'
          } relative flex-1 min-w-0 h-full`}
        >
          {activeSection === 'assistant' ? (
            <div className="flex-1 min-w-0 h-full flex flex-col">
              <div className="md:hidden h-12 px-3 bg-white dark:bg-[#202C33] border-b border-[#E2E8F0] dark:border-[#222E35] flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setActiveSection('chats');
                    setMobileShowThread(false);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#087F69] dark:text-[#00A884] min-h-[44px] px-2"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Retour</span>
                </button>
              </div>
              <div className="flex-1 min-h-0">
                <AssistantPanel
                  activeConversation={activeConversation}
                  onInsertDraft={(text) => {
                    if (!activeConversation) return;
                    handleDraftChange(activeConversation.id, text);
                    setActiveSection('chats');
                    setMobileShowThread(true);
                  }}
                />
              </div>
            </div>
          ) : activeSection === 'admin' && userProfile.role === 'admin' ? (
            <div className="flex-1 min-w-0 h-full flex flex-col">
              <div className="md:hidden h-12 px-3 bg-white dark:bg-[#202C33] border-b border-[#E2E8F0] dark:border-[#222E35] flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setActiveSection('chats');
                    setMobileShowThread(false);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#087F69] dark:text-[#00A884] min-h-[44px] px-2"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Retour</span>
                </button>
              </div>
              <div className="flex-1 min-h-0">
                <AdminPanel />
              </div>
            </div>
          ) : (
            <>
              <ChatWindow
                conversation={activeConversation}
                wallpaper={settings.wallpaper}
                enterToSend={settings.enterToSend}
                dataSaver={settings.dataSaver}
                isTyping={
                  activeConversation ? typingIds.includes(activeConversation.id) : false
                }
                highlightedMessageId={highlightedMessageId}
                rightDrawerMode={rightDrawerMode}
                draftValue={
                  activeConversation
                    ? drafts[activeConversation.id] ?? activeConversation.draft ?? ''
                    : ''
                }
                onDraftChange={handleDraftChange}
                onBackMobile={() => setMobileShowThread(false)}
                onCloseChat={() => {
                  setActiveConversationId(null);
                  setRightDrawerMode(null);
                  setMobileShowThread(false);
                }}
                onToggleRightDrawer={(mode) =>
                  setRightDrawerMode((curr) => (curr === mode ? null : mode))
                }
                onStartCall={(type) => {
                  if (activeConversation) {
                    void handleStartCall(activeConversation.id, type);
                  }
                }}
                onSendMessage={(payload) => void handleSendMessage(payload)}
                onEditMessage={handleEditMessage}
                onForwardMessage={(msg) => setForwardModalMessage(msg)}
                onPinMessage={handlePinMessage}
                onUnpinMessage={() => {
                  if (activeConversation) handleUnpinMessage(activeConversation.id);
                }}
                onJumpToMessage={(msgId) => {
                  if (activeConversation) handleJumpToMessage(activeConversation.id, msgId);
                }}
                onToggleReaction={handleToggleReaction}
                onToggleStar={handleToggleStar}
                onRequestDeleteMessage={(msg) => setDeleteChoiceMessage(msg)}
                onVotePoll={handleVotePoll}
                onOpenPollModal={() => setPollModalOpen(true)}
                onOpenLightbox={(url, caption, kind = 'image') =>
                  setLightboxMedia({ url, caption, kind })
                }
                onOpenNewChat={() => setNewChatModal('direct')}
                onOpenQrLock={() => setQrLockOpen(true)}
                onTranscribeVoice={handleTranscribeVoice}
                transcribingMessageIds={transcribingMessageIds}
                translationTargetLang={settings.translationTargetLang}
                autoTranslateIncoming={settings.autoTranslateIncoming}
                translatingMessageIds={translatingMessageIds}
                translationErrors={translationErrors}
                onTranslateMessage={(messageId) => {
                  if (!activeConversation) return;
                  const msg = activeConversation.messages.find((m) => m.id === messageId);
                  if (msg) {
                    void translateMessage(
                      activeConversation.id,
                      msg,
                      settings.translationTargetLang
                    );
                  }
                }}
                onToggleTranslationView={(messageId) => {
                  if (!activeConversationId) return;
                  setConversations((prev) =>
                    prev.map((c) =>
                      c.id === activeConversationId
                        ? { ...c, messages: toggleMessageTranslationView(c.messages, messageId) }
                        : c
                    )
                  );
                }}
                onToggleAutoTranslate={() =>
                  handleUpdateSettings({ autoTranslateIncoming: !settings.autoTranslateIncoming })
                }
                onChangeTargetLanguage={(lang) =>
                  handleUpdateSettings({ translationTargetLang: lang })
                }
                onTranslateAllIncoming={() => {
                  if (!activeConversation) return;
                  const targets = activeConversation.messages.filter((m) =>
                    shouldAutoTranslateMessage(m, settings.translationTargetLang)
                  );
                  if (targets.length > 0) {
                    void translateMessagesBatch(
                      activeConversation.id,
                      targets.slice(-15),
                      settings.translationTargetLang
                    );
                  }
                }}
              />

              {/* Right Contextual Drawer */}
              {rightDrawerMode && activeConversation && (
                <RightDrawer
                  mode={rightDrawerMode}
                  conversation={activeConversation}
                  contacts={contacts}
                  onClose={() => setRightDrawerMode(null)}
                  onJumpToMessage={(msgId) =>
                    handleJumpToMessage(activeConversation.id, msgId)
                  }
                  onToggleMute={(id) => {
                    const nextVal = !activeConversation.muted;
                    setConversations((prev) =>
                      prev.map((c) => (c.id === id ? { ...c, muted: nextVal } : c))
                    );
                    void api.updateConversationState(id, { muted: nextVal }).catch(() => {});
                  }}
                  onToggleFavorite={(id) => {
                    const nextVal = !activeConversation.favorite;
                    setConversations((prev) =>
                      prev.map((c) => (c.id === id ? { ...c, favorite: nextVal } : c))
                    );
                    void api.updateConversationState(id, { favorite: nextVal }).catch(() => {});
                  }}
                  onToggleArchive={(id) => {
                    const nextVal = !activeConversation.archived;
                    setConversations((prev) =>
                      prev.map((c) => (c.id === id ? { ...c, archived: nextVal } : c))
                    );
                    setActiveConversationId(null);
                    setRightDrawerMode(null);
                    void api.updateConversationState(id, { archived: nextVal }).catch(() => {});
                  }}
                  onClearMessages={(id) => {
                    setConversations((prev) =>
                      prev.map((c) => (c.id === id ? { ...c, messages: [] } : c))
                    );
                    void api.updateConversationState(id, { clearMessages: true }).catch(() => {});
                  }}
                  onOpenLightbox={(url, caption, kind = 'image') =>
                    setLightboxMedia({ url, caption, kind })
                  }
                  onToggleBlock={(userId, blocked) => void handleToggleBlock(userId, blocked)}
                  onReportUser={(userId, reason, blockToo) =>
                    void handleReportUser(userId, reason, blockToo)
                  }
                  onUpdateEphemeral={handleUpdateEphemeral}
                  onUnpinMessage={handleUnpinMessage}
                  onUpdateGroup={handleUpdateGroup}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Modals & Overlays */}
      {newChatModal && (
        <NewChatModal
          initialTab={newChatModal}
          contacts={contacts}
          userCountryCode={userProfile.countryCode}
          userInviteHandle={
            userProfile.username ? `@${userProfile.username}` : userProfile.id
          }
          onClose={() => setNewChatModal(null)}
          onStartDirectChat={(c) => void handleStartDirectChat(c)}
          onCreateGroup={(name, ids) => void handleCreateGroup(name, ids)}
          onAddContact={handleAddContact}
          onToggleBlock={handleToggleBlock}
          onReportUser={handleReportUser}
        />
      )}

      {pollModalOpen && activeConversation && (
        <PollModal
          onClose={() => setPollModalOpen(false)}
          onSubmit={(question, optionLabels) => {
            void handleSendMessage({
              text: '',
              kind: 'poll',
              poll: {
                question,
                allowMultiple: false,
                options: optionLabels.map((label, idx) => ({
                  id: `opt-${Date.now()}-${idx}`,
                  label,
                  voterIds: [],
                })),
              },
            });
            setPollModalOpen(false);
          }}
        />
      )}

      {activeStatusModal && (
        <StatusViewerModal
          status={activeStatusModal}
          onReply={async (statusId, text) => {
            const res = await api.replyToStatus(statusId, text);
            setConversations((prev) => {
              const exists = prev.some((c) => c.id === res.conversation.id);
              return exists
                ? prev.map((c) => (c.id === res.conversation.id ? res.conversation : c))
                : [res.conversation, ...prev];
            });
          }}
          onClose={() => setActiveStatusModal(null)}
        />
      )}

      {displayedCall && (
        <CallOverlay
          call={displayedCall}
          contactName={callConversation?.name ?? displayedCall.peerName}
          initials={callConversation?.initials ?? displayedCall.peerInitials}
          avatarUrl={callConversation?.avatarUrl ?? displayedCall.peerAvatarUrl}
          accentColor={callConversation?.accentColor ?? displayedCall.peerAccentColor}
          callType={displayedCall.callType}
          isIncoming={Boolean(incomingCall && incomingCall.id === displayedCall.id)}
          latestSignal={latestRtcSignal}
          onSendSignal={(payload) => wsHandleRef.current?.sendWebRtcSignal(payload)}
          onAcceptIncoming={() => void handleAcceptIncomingCall()}
          onRejectIncoming={() => void handleRejectIncomingCall()}
          onEndCall={() => void handleEndCall()}
        />
      )}

      {lightboxMedia && (
        <MediaLightbox
          url={lightboxMedia.url}
          caption={lightboxMedia.caption}
          kind={lightboxMedia.kind}
          onClose={() => setLightboxMedia(null)}
        />
      )}

      {qrLockOpen && (
        <QrLockModal userProfile={userProfile} onClose={() => setQrLockOpen(false)} />
      )}

      {forwardModalMessage && (
        <ForwardMessageModal
          message={forwardModalMessage}
          conversations={conversations}
          onForward={(targetConvId) => void handleForwardMessage(targetConvId)}
          onClose={() => setForwardModalMessage(null)}
        />
      )}

      {deleteChoiceMessage && (
        <ConfirmActionModal
          title="Supprimer ce message ?"
          description="Choisissez de masquer le message uniquement sur votre appareil ou de le supprimer pour tous les participants."
          primaryLabel={
            deleteChoiceMessage.senderId === 'me'
              ? 'Supprimer pour tout le monde'
              : 'Supprimer pour moi'
          }
          secondaryLabel={
            deleteChoiceMessage.senderId === 'me' ? 'Supprimer pour moi uniquement' : undefined
          }
          destructive
          onPrimary={() =>
            handleConfirmDeleteMessage(
              deleteChoiceMessage.senderId === 'me' ? 'all' : 'self'
            )
          }
          onSecondary={
            deleteChoiceMessage.senderId === 'me'
              ? () => handleConfirmDeleteMessage('self')
              : undefined
          }
          onClose={() => setDeleteChoiceMessage(null)}
        />
      )}

      {deleteAccountConfirmOpen && (
        <ConfirmActionModal
          title="Supprimer votre compte MasoloApp ?"
          description="Cette action effacera définitivement votre profil, vos sessions et votre accès au compte. Elle est irréversible."
          primaryLabel="Supprimer définitivement"
          destructive
          onPrimary={() => void handleDeleteAccount()}
          onClose={() => setDeleteAccountConfirmOpen(false)}
        />
      )}

      {approveQrState && (
        <ApproveQrDeviceModal
          preview={approveQrState.preview}
          secret={approveQrState.secret}
          onApproved={async () => {
            setApproveQrState(null);
            const sessData = await api.fetchSessions();
            setSessions(sessData.sessions);
            setLiveToast({
              title: 'Appareil connecté',
              body: `${approveQrState.preview.deviceName} est désormais lié à votre compte.`,
            });
          }}
          onRejected={() => setApproveQrState(null)}
          onClose={() => setApproveQrState(null)}
        />
      )}

      {reauthState && (
        <ReauthModal
          profile={userProfile}
          reason={reauthState.reason}
          onSuccess={async () => {
            const retry = reauthState.retryAction;
            setReauthState(null);
            await retry();
          }}
          onClose={() => setReauthState(null)}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}
