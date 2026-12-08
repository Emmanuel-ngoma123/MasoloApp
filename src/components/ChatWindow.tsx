import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import {
  ArrowLeft,
  BarChart2,
  Check,
  CheckCheck,
  Clock,
  Copy,
  Download,
  Edit3,
  FileText,
  Forward,
  Image as ImageIcon,
  Languages,
  Loader2,
  Lock,
  Mic,
  MoreVertical,
  Paperclip,
  Pause,
  Phone,
  Pin,
  Play,
  QrCode,
  Reply,
  Search,
  SendHorizontal,
  Smile,
  Sparkles,
  Square,
  Star,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import {
  filterActiveMessages,
  formatDuration,
  formatTime24,
  getTranslatableText,
  LANGUAGE_LABELS,
  type Conversation,
  type Message,
  type TargetLanguage,
  type WallpaperId,
} from '../utils/chatLogic';
import { compressImageDataUrl } from '../utils/offlineQueue';
import { ASSETS } from '../data/seedData';
import { api } from '../services/api';
import { Avatar } from './Avatar';
import { BrandLogo } from './BrandLogo';

interface ChatWindowProps {
  conversation: Conversation | null;
  wallpaper: WallpaperId;
  enterToSend: boolean;
  dataSaver?: boolean;
  isTyping: boolean;
  highlightedMessageId: string | null;
  rightDrawerMode: 'info' | 'search' | null;
  draftValue: string;
  onDraftChange: (conversationId: string, text: string) => void;
  onBackMobile: () => void;
  onCloseChat: () => void;
  onToggleRightDrawer: (mode: 'info' | 'search') => void;
  onStartCall: (type: 'audio' | 'video') => void;
  onSendMessage: (payload: {
    text: string;
    kind?: Message['kind'];
    replyTo?: Message['replyTo'];
    attachment?: Message['attachment'];
  }) => void;
  onEditMessage: (messageId: string, newText: string) => Promise<void> | void;
  onForwardMessage: (message: Message) => void;
  onPinMessage: (messageId: string) => void;
  onUnpinMessage: () => void;
  onJumpToMessage: (messageId: string) => void;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onToggleStar: (messageId: string) => void;
  onRequestDeleteMessage: (message: Message) => void;
  onVotePoll: (messageId: string, optionId: string) => void;
  onOpenPollModal: () => void;
  onOpenLightbox: (url: string, caption?: string, kind?: 'image' | 'video') => void;
  onOpenNewChat: () => void;
  onOpenQrLock?: () => void;
  onTranscribeVoice: (messageId: string) => Promise<void> | void;
  transcribingMessageIds: string[];
  translationTargetLang: TargetLanguage;
  autoTranslateIncoming: boolean;
  translatingMessageIds: string[];
  translationErrors: Record<string, string>;
  onTranslateMessage: (messageId: string) => void;
  onToggleTranslationView: (messageId: string) => void;
  onToggleAutoTranslate: () => void;
  onChangeTargetLanguage: (lang: TargetLanguage) => void;
  onTranslateAllIncoming: () => void;
}

const QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '🔥', '👏'];
const PICKER_EMOJIS = [
  '😀', '😄', '😅', '😊', '😍', '🤩',
  '🤔', '🙌', '👏', '👍', '❤️', '🔥',
  '🎉', '✨', '🚀', '💡', '📌', '✅',
  '☕', '📎', '📅', '💬', '🎧', '🙏',
];
const STICKERS = [
  { emoji: '🥳', label: 'Bravo' },
  { emoji: '🤝', label: 'Accord' },
  { emoji: '🚀', label: 'En route' },
  { emoji: '❤️‍🔥', label: 'Top' },
  { emoji: '☕', label: 'Pause café' },
  { emoji: '🌍', label: 'Masolo' },
  { emoji: '🎯', label: 'Validé' },
  { emoji: '🙏🏾', label: 'Merci' },
];

function renderTextWithMentions(text: string) {
  const parts = text.split(/(@[a-z0-9_]{3,24})/gi);
  return parts.map((part, idx) =>
    /^@[a-z0-9_]{3,24}$/i.test(part) ? (
      <span
        key={idx}
        className="font-semibold text-[#087F69] dark:text-[#00A884] bg-[#DDF7E5]/60 dark:bg-[#00A884]/15 px-1 rounded"
      >
        {part}
      </span>
    ) : (
      <span key={idx}>{part}</span>
    )
  );
}

function VoiceNotePlayer({
  url,
  durationSec,
  waveform,
  transcription,
  transcribing,
  onTranscribe,
  isOutgoing,
}: {
  url?: string;
  durationSec: number;
  waveform: number[];
  transcription?: string;
  transcribing: boolean;
  onTranscribe: () => void;
  isOutgoing: boolean;
}) {
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [speed, setSpeed] = useState<1 | 1.5 | 2>(1);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (url && audioRef.current) {
      audioRef.current.playbackRate = speed;
    }
  }, [speed, url]);

  useEffect(() => {
    if (url || !playing) return;
    const stepMs = 100;
    const totalMs = Math.max(2000, durationSec * 1000);
    const timer = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev + (stepMs * speed) / totalMs;
        if (next >= 1) {
          setPlaying(false);
          return 0;
        }
        return next;
      });
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [playing, durationSec, speed, url]);

  const togglePlay = () => {
    if (url && audioRef.current) {
      if (playing) {
        audioRef.current.pause();
        setPlaying(false);
      } else {
        void audioRef.current.play().catch(() => {});
        setPlaying(true);
      }
    } else {
      setPlaying((p) => !p);
    }
  };

  const elapsedSec = Math.round(progress * durationSec);

  return (
    <div className="space-y-1.5 min-w-[230px] sm:min-w-[260px]">
      {url && (
        <audio
          ref={audioRef}
          src={url}
          preload="metadata"
          onTimeUpdate={() => {
            const el = audioRef.current;
            if (el && el.duration && Number.isFinite(el.duration)) {
              setProgress(el.currentTime / el.duration);
            }
          }}
          onEnded={() => {
            setPlaying(false);
            setProgress(0);
          }}
          className="hidden"
        />
      )}
      <div className="flex items-center gap-2.5 py-1">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? 'Mettre en pause le message vocal' : 'Lire le message vocal'}
          className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors ${
            isOutgoing
              ? 'bg-[#087F69] text-white hover:opacity-90'
              : 'bg-[#F3F5F6] dark:bg-[#2A3942] text-[#172B3A] dark:text-[#E9EDEF] hover:bg-[#E2E8F0] dark:hover:bg-[#374248]'
          }`}
        >
          {playing ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
        </button>

        <div className="flex-1 flex flex-col gap-1">
          <div className="flex items-center gap-[2px] h-7" aria-hidden="true">
            {waveform.map((heightPct, idx) => {
              const barProgress = idx / waveform.length;
              const active = barProgress <= progress;
              return (
                <span
                  key={idx}
                  className={`w-[3px] rounded-full transition-colors ${
                    active
                      ? 'bg-[#087F69] dark:bg-[#00A884]'
                      : 'bg-[#667085]/45 dark:bg-[#8696A0]/50'
                  }`}
                  style={{ height: `${Math.max(20, Math.min(100, heightPct))}%` }}
                />
              );
            })}
          </div>
          <div className="flex items-center justify-between text-[11px] text-[#667085] dark:text-[#8696A0] tabular-nums">
            <span>{playing ? formatDuration(elapsedSec) : formatDuration(durationSec)}</span>
            <div className="flex items-center gap-1.5">
              {url && !transcription && (
                <button
                  type="button"
                  disabled={transcribing}
                  onClick={onTranscribe}
                  className="px-1.5 py-0.5 rounded bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884] font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  {transcribing ? 'IA…' : 'Transcrire'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSpeed((s) => (s === 1 ? 1.5 : s === 1.5 ? 2 : 1))}
                aria-label={`Vitesse de lecture ${speed}x`}
                className="px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 font-medium hover:bg-black/10 dark:hover:bg-white/15"
              >
                {speed}x
              </button>
            </div>
          </div>
        </div>
      </div>
      {transcription && (
        <div className="px-2.5 py-1.5 rounded-lg bg-black/5 dark:bg-black/25 text-xs text-[#172B3A] dark:text-[#E9EDEF] italic">
          « {transcription} »
        </div>
      )}
    </div>
  );
}

export function ChatWindow({
  conversation,
  wallpaper,
  enterToSend,
  dataSaver = false,
  isTyping,
  highlightedMessageId,
  rightDrawerMode,
  draftValue,
  onDraftChange,
  onBackMobile,
  onCloseChat,
  onToggleRightDrawer,
  onStartCall,
  onSendMessage,
  onEditMessage,
  onForwardMessage,
  onPinMessage,
  onUnpinMessage,
  onJumpToMessage,
  onToggleReaction,
  onToggleStar,
  onRequestDeleteMessage,
  onVotePoll,
  onOpenPollModal,
  onOpenLightbox,
  onOpenNewChat,
  onOpenQrLock,
  onTranscribeVoice,
  transcribingMessageIds,
  translationTargetLang,
  autoTranslateIncoming,
  translatingMessageIds,
  translationErrors,
  onTranslateMessage,
  onToggleTranslationView,
  onToggleAutoTranslate,
  onChangeTargetLanguage,
  onTranslateAllIncoming,
}: ChatWindowProps) {
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const [pickerTab, setPickerTab] = useState<'emojis' | 'stickers'>('emojis');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [showTranslateMenu, setShowTranslateMenu] = useState(false);
  const [activeReactionMsgId, setActiveReactionMsgId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [polishingAi, setPolishingAi] = useState(false);
  const [smartReplies, setSmartReplies] = useState<string[]>([]);
  const [loadingSmartReplies, setLoadingSmartReplies] = useState(false);

  // Real MediaRecorder Voice state
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recordedPreview, setRecordedPreview] = useState<{
    dataUrl: string;
    durationSec: number;
  } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordStartRef = useRef<number>(0);

  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const docMediaInputRef = useRef<HTMLInputElement | null>(null);
  const msgRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Reset composer popovers on conversation switch
  useEffect(() => {
    setReplyingTo(null);
    setEditingMessage(null);
    setShowEmojiPicker(false);
    setShowAttachMenu(false);
    setShowTranslateMenu(false);
    setActiveReactionMsgId(null);
    setSmartReplies([]);
    setRecording(false);
    setRecordSeconds(0);
    setRecordedPreview(null);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  }, [conversation?.id]);

  // Scroll to bottom when new messages arrive or conversation switches
  useEffect(() => {
    if (!highlightedMessageId) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [conversation?.id, conversation?.messages.length, isTyping, highlightedMessageId]);

  // Scroll to highlighted message
  useEffect(() => {
    if (highlightedMessageId && msgRefs.current[highlightedMessageId]) {
      msgRefs.current[highlightedMessageId]?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [highlightedMessageId]);

  // Voice recording timer
  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => {
      setRecordSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [recording]);

  if (!conversation) {
    return (
      <section
        aria-label="Accueil messagerie MasoloApp"
        className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-[#F3F5F6] dark:bg-[#222E35] border-l border-[#E2E8F0] dark:border-[#222E35]"
      >
        <div className="max-w-md space-y-5 flex flex-col items-center">
          <BrandLogo size={64} showWordmark subtitle="Les échanges qui nous rapprochent" />
          <div className="space-y-2 pt-2">
            <h2 className="text-xl font-bold text-[#172B3A] dark:text-[#E9EDEF] tracking-tight">
              Échangez avec vos proches en temps réel
            </h2>
            <p className="text-sm text-[#667085] dark:text-[#8696A0] leading-relaxed">
              Sélectionnez une discussion à gauche ou retrouvez un proche par e-mail, numéro de
              téléphone, @nom ou QR code pour démarrer un échange instantané.
            </p>
          </div>
          <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onOpenNewChat}
              className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] hover:opacity-95 transition-opacity"
            >
              Discuter (e-mail, numéro, annuaire)
            </button>
            {onOpenQrLock && (
              <button
                type="button"
                onClick={onOpenQrLock}
                className="px-4 py-2.5 rounded-xl text-sm font-semibold bg-white dark:bg-[#111B21] text-[#172B3A] dark:text-[#E9EDEF] border border-[#E2E8F0] dark:border-[#2A3942] hover:bg-[#F3F5F6] dark:hover:bg-[#202C33] transition-colors inline-flex items-center gap-1.5"
              >
                <QrCode className="w-4 h-4 text-[#087F69] dark:text-[#00A884]" />
                <span>Partager le lien / QR</span>
              </button>
            )}
          </div>
          <p className="pt-4 inline-flex items-center justify-center gap-1.5 text-xs text-[#667085] dark:text-[#8696A0]">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Vos échanges sur MasoloApp sont chiffrés et protégés</span>
          </p>
        </div>
      </section>
    );
  }

  const activeMessages = filterActiveMessages(conversation.messages);
  const pinnedMsg = conversation.pinnedMessageId
    ? activeMessages.find((m) => m.id === conversation.pinnedMessageId && !m.deleted)
    : undefined;

  // Mention detection (@query at cursor/end)
  const mentionMatch = /(?:^|\s)@([a-z0-9_]*)$/i.exec(draftValue);
  const mentionQuery = mentionMatch ? mentionMatch[1].toLowerCase() : null;
  const mentionCandidates =
    mentionQuery !== null
      ? conversation.participants
          .filter(
            (p) =>
              p.username &&
              (p.username.toLowerCase().includes(mentionQuery) ||
                p.name.toLowerCase().includes(mentionQuery))
          )
          .slice(0, 5)
      : [];

  const handleInsertMention = (username: string) => {
    const updated = draftValue.replace(/@[a-z0-9_]*$/i, `@${username} `);
    onDraftChange(conversation.id, updated);
    textareaRef.current?.focus();
  };

  const handleSendText = async () => {
    const trimmed = draftValue.trim();
    if (!trimmed) return;

    if (editingMessage) {
      await onEditMessage(editingMessage.id, trimmed);
      setEditingMessage(null);
      onDraftChange(conversation.id, '');
      if (textareaRef.current) textareaRef.current.style.height = 'auto';
      return;
    }

    onSendMessage({
      text: trimmed,
      kind: 'text',
      replyTo: replyingTo
        ? {
            messageId: replyingTo.id,
            senderName: replyingTo.senderId === 'me' ? 'Vous' : replyingTo.senderName,
            previewText:
              replyingTo.text ||
              replyingTo.attachment?.caption ||
              replyingTo.attachment?.fileName ||
              replyingTo.poll?.question ||
              'Message',
          }
        : undefined,
    });
    onDraftChange(conversation.id, '');
    setReplyingTo(null);
    setShowEmojiPicker(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handlePolishWithAi = async () => {
    const trimmed = draftValue.trim();
    if (!trimmed || polishingAi) return;
    setPolishingAi(true);
    try {
      const res = await api.aiAssist({
        mode: 'reformulate',
        text: trimmed,
        tone: 'professionnel et naturel',
      });
      if (res.result) {
        onDraftChange(conversation.id, res.result);
      }
    } catch {
      // keep existing draft
    } finally {
      setPolishingAi(false);
    }
  };

  const handleFetchSmartReplies = async () => {
    if (!conversation || loadingSmartReplies) return;
    const contextMessages = conversation.messages
      .filter((m) => !m.deleted && (m.text?.trim() || m.attachment?.caption?.trim()))
      .slice(-6)
      .map((m) => `${m.senderId === 'me' ? 'Moi' : m.senderName}: ${(m.text || m.attachment?.caption || '').trim()}`);
    if (contextMessages.length === 0) return;

    setLoadingSmartReplies(true);
    try {
      const res = await api.aiAssist({
        mode: 'suggest_replies',
        contextMessages,
      });
      if (Array.isArray(res.suggestions) && res.suggestions.length > 0) {
        setSmartReplies(res.suggestions.slice(0, 3));
      }
    } catch {
      // ignore suggestion failure cleanly
    } finally {
      setLoadingSmartReplies(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && enterToSend) {
      e.preventDefault();
      void handleSendText();
    }
  };

  const handleTextareaChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    onDraftChange(conversation.id, e.target.value);
    e.target.style.height = 'auto';
    e.target.style.height = `${Math.min(120, e.target.scrollHeight)}px`;
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setShowAttachMenu(false);
    if (!file) return;
    const rawDataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
    if (!rawDataUrl) return;
    const compressed = await compressImageDataUrl(rawDataUrl, {
      maxDimension: dataSaver ? 900 : 1280,
      quality: dataSaver ? 0.68 : 0.8,
    });
    onSendMessage({
      text: '',
      kind: 'image',
      attachment: {
        url: compressed,
        caption: file.name.replace(/\.[^.]+$/, ''),
        fileName: file.name,
      },
    });
  };

  const handleGenericMediaUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setShowAttachMenu(false);
    if (!file) return;

    const rawDataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
    if (!rawDataUrl) return;

    const sizeLabel =
      file.size > 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(1)} Mo`
        : `${Math.max(1, Math.round(file.size / 1024))} Ko`;

    if (file.type.startsWith('video/')) {
      try {
        const uploaded = await api.uploadMedia(rawDataUrl, file.name);
        onSendMessage({
          text: '',
          kind: 'video',
          attachment: {
            url: uploaded.url,
            mimeType: uploaded.mimeType,
            fileName: file.name,
            fileSize: sizeLabel,
            caption: file.name.replace(/\.[^.]+$/, ''),
          },
        });
      } catch {
        onSendMessage({
          text: '',
          kind: 'video',
          attachment: { url: rawDataUrl, fileName: file.name, fileSize: sizeLabel },
        });
      }
      return;
    }

    if (file.type.startsWith('audio/')) {
      try {
        const uploaded = await api.uploadMedia(rawDataUrl, file.name);
        onSendMessage({
          text: '',
          kind: 'voice',
          attachment: {
            url: uploaded.url,
            mimeType: uploaded.mimeType,
            fileName: file.name,
            durationSec: 15,
            waveform: [35, 65, 50, 80, 45, 70, 55, 40, 60, 45, 75, 50, 40, 65, 55, 35],
          },
        });
      } catch {
        // ignore
      }
      return;
    }

    try {
      const uploaded = await api.uploadMedia(rawDataUrl, file.name);
      onSendMessage({
        text: '',
        kind: 'document',
        attachment: {
          url: uploaded.url,
          mimeType: uploaded.mimeType,
          fileName: file.name,
          fileSize: `${sizeLabel} · Document`,
        },
      });
    } catch {
      onSendMessage({
        text: '',
        kind: 'document',
        attachment: { fileName: file.name, fileSize: `${sizeLabel} · Document` },
      });
    }
  };

  const startVoiceRecording = async () => {
    setRecordedPreview(null);
    setRecordSeconds(0);
    recordStartRef.current = Date.now();
    setRecording(true);
    audioChunksRef.current = [];

    try {
      if (navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined') {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const recorder = new MediaRecorder(stream);
        mediaRecorderRef.current = recorder;

        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
        };

        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          const duration = Math.max(
            1,
            Math.round((Date.now() - recordStartRef.current) / 1000)
          );
          if (audioChunksRef.current.length > 0) {
            const blob = new Blob(audioChunksRef.current, {
              type: recorder.mimeType || 'audio/webm',
            });
            const reader = new FileReader();
            reader.onload = () => {
              if (typeof reader.result === 'string') {
                setRecordedPreview({ dataUrl: reader.result, durationSec: duration });
              }
            };
            reader.readAsDataURL(blob);
          }
        };

        recorder.start();
      }
    } catch {
      // Fallback: timer continues so user can discard or send simulated note if mic blocked
    }
  };

  const stopRecordingForPreview = () => {
    const duration = Math.max(2, recordSeconds);
    setRecording(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      const waveform = Array.from({ length: 20 }, (_, i) =>
        Math.round(30 + Math.abs(Math.sin(i * 0.7 + duration)) * 65)
      );
      onSendMessage({
        text: '',
        kind: 'voice',
        attachment: { durationSec: duration, waveform },
      });
      setRecordSeconds(0);
    }
  };

  const sendRecordedVoice = async () => {
    if (!recordedPreview) return;
    const duration = recordedPreview.durationSec;
    const waveform = Array.from({ length: 20 }, (_, i) =>
      Math.round(28 + Math.abs(Math.sin(i * 0.65 + duration)) * 65)
    );
    let url = recordedPreview.dataUrl;
    let mimeType = 'audio/webm';
    try {
      const uploaded = await api.uploadMedia(
        recordedPreview.dataUrl,
        `vocal-${Date.now()}.webm`
      );
      url = uploaded.url;
      mimeType = uploaded.mimeType;
    } catch {
      // keep dataUrl fallback
    }
    onSendMessage({
      text: '',
      kind: 'voice',
      attachment: { url, mimeType, durationSec: duration, waveform },
    });
    setRecordedPreview(null);
    setRecordSeconds(0);
  };

  const handleCopyMessage = (msg: Message) => {
    const content = msg.text || msg.attachment?.caption || msg.attachment?.fileName || '';
    if (!content) return;
    navigator.clipboard?.writeText(content).catch(() => {});
    setCopiedId(msg.id);
    window.setTimeout(() => setCopiedId(null), 1500);
  };

  const subtitleText = isTyping
    ? 'est en train d’écrire…'
    : conversation.isGroup
    ? conversation.participants.map((p) => p.name.split(' ')[0]).join(', ') + ', Vous'
    : conversation.isOnline
    ? 'en ligne'
    : conversation.lastSeen ?? 'hors ligne';

  const ephemeralLabel =
    conversation.ephemeralSeconds === 86400
      ? 'Éphémères 24h'
      : conversation.ephemeralSeconds === 604800
      ? 'Éphémères 7j'
      : conversation.ephemeralSeconds === 2592000
      ? 'Éphémères 30j'
      : null;

  let lastDateLabel: string | undefined;

  return (
    <section
      aria-label={`Discussion avec ${conversation.name}`}
      className="flex-1 flex flex-col h-full min-w-0 relative"
    >
      {/* Chat Header */}
      <header className="h-16 px-3 sm:px-4 flex items-center justify-between gap-3 shrink-0 bg-[#F3F5F6] dark:bg-[#202C33] border-b border-[#E2E8F0] dark:border-[#222E35] z-10">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBackMobile}
            aria-label="Retour à la liste des discussions"
            className="md:hidden w-10 h-10 rounded-full flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#E2E8F0] dark:hover:bg-[#2A3942]"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => onToggleRightDrawer('info')}
            className="flex items-center gap-3 min-w-0 text-left rounded-lg py-1 pr-2 hover:bg-black/5 dark:hover:bg-white/5 transition-colors focus-visible:outline-2 focus-visible:outline-[#087F69]"
          >
            <Avatar
              name={conversation.name}
              initials={conversation.initials}
              avatarUrl={conversation.avatarUrl}
              accentColor={conversation.accentColor}
              isGroup={conversation.isGroup}
              size="md"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[15px] font-semibold text-[#172B3A] dark:text-[#E9EDEF] truncate">
                  {conversation.name}
                </span>
                {ephemeralLabel && (
                  <span className="px-1.5 py-0.5 rounded bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[10px] font-semibold text-[#087F69] dark:text-[#00A884] shrink-0">
                    {ephemeralLabel}
                  </span>
                )}
              </div>
              <div
                className={`text-xs truncate ${
                  isTyping || conversation.isOnline
                    ? 'text-[#087F69] dark:text-[#00A884] font-medium'
                    : 'text-[#667085] dark:text-[#8696A0]'
                }`}
              >
                {subtitleText}
              </div>
            </div>
          </button>
        </div>

        <div className="relative flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowTranslateMenu((v) => !v)}
            aria-label="Options de traduction"
            aria-expanded={showTranslateMenu}
            title="Traduction en temps réel"
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors relative ${
              autoTranslateIncoming || showTranslateMenu
                ? 'bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884]'
                : 'text-[#667085] dark:text-[#AEBAC1] hover:bg-[#E2E8F0] dark:hover:bg-[#2A3942]'
            }`}
          >
            <Languages className="w-[18px] h-[18px]" />
            {autoTranslateIncoming && (
              <span
                aria-hidden="true"
                className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#087F69] dark:bg-[#00A884]"
              />
            )}
          </button>

          {showTranslateMenu && (
            <div
              role="dialog"
              aria-label="Paramètres de traduction"
              className="absolute right-0 top-12 z-30 w-72 p-4 rounded-xl bg-white dark:bg-[#233138] shadow-xl border border-[#E2E8F0] dark:border-[#313D45] space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
                  Traduction en direct
                </span>
                <button
                  type="button"
                  onClick={() => setShowTranslateMenu(false)}
                  aria-label="Fermer les options de traduction"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#F3F5F6] dark:hover:bg-[#2A3942]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={onToggleAutoTranslate}
                className="w-full flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#F3F5F6] dark:bg-[#182229] text-left hover:bg-[#E2E8F0] dark:hover:bg-[#2A3942] transition-colors"
              >
                <div>
                  <div className="text-xs font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
                    Auto-traduction temps réel
                  </div>
                  <div className="text-[11px] text-[#667085] dark:text-[#8696A0]">
                    Traduit automatiquement les messages reçus
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold shrink-0 ${
                    autoTranslateIncoming
                      ? 'bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21]'
                      : 'bg-black/10 dark:bg-white/10 text-[#667085] dark:text-[#AEBAC1]'
                  }`}
                >
                  {autoTranslateIncoming ? 'Actif' : 'Inactif'}
                </span>
              </button>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#667085] dark:text-[#AEBAC1]">
                  Langue de traduction
                </span>
                <select
                  value={translationTargetLang}
                  onChange={(e) => onChangeTargetLanguage(e.target.value as TargetLanguage)}
                  aria-label="Langue cible de traduction"
                  className="w-full h-9 px-2.5 rounded-lg bg-[#F3F5F6] dark:bg-[#182229] text-xs font-medium text-[#172B3A] dark:text-[#E9EDEF] border border-[#E2E8F0] dark:border-[#313D45] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                >
                  {(Object.keys(LANGUAGE_LABELS) as TargetLanguage[]).map((code) => (
                    <option key={code} value={code}>
                      {LANGUAGE_LABELS[code]}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                onClick={() => {
                  onTranslateAllIncoming();
                  setShowTranslateMenu(false);
                }}
                className="w-full py-2 px-3 rounded-lg bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-xs font-semibold hover:opacity-95 transition-opacity"
              >
                Traduire les messages reçus
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => onStartCall('video')}
            aria-label="Appel vidéo"
            title="Appel vidéo WebRTC"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#E2E8F0] dark:hover:bg-[#2A3942] transition-colors"
          >
            <Video className="w-[18px] h-[18px]" />
          </button>
          <button
            type="button"
            onClick={() => onStartCall('audio')}
            aria-label="Appel audio"
            title="Appel audio WebRTC"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#E2E8F0] dark:hover:bg-[#2A3942] transition-colors"
          >
            <Phone className="w-[18px] h-[18px]" />
          </button>
          <button
            type="button"
            onClick={() => onToggleRightDrawer('search')}
            aria-label="Rechercher dans la discussion"
            title="Rechercher dans la discussion"
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
              rightDrawerMode === 'search'
                ? 'bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884]'
                : 'text-[#667085] dark:text-[#AEBAC1] hover:bg-[#E2E8F0] dark:hover:bg-[#2A3942]'
            }`}
          >
            <Search className="w-[18px] h-[18px]" />
          </button>
          <button
            type="button"
            onClick={() => onToggleRightDrawer('info')}
            aria-label="Informations du contact"
            title="Informations du contact"
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
              rightDrawerMode === 'info'
                ? 'bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884]'
                : 'text-[#667085] dark:text-[#AEBAC1] hover:bg-[#E2E8F0] dark:hover:bg-[#2A3942]'
            }`}
          >
            <MoreVertical className="w-[18px] h-[18px]" />
          </button>
          <button
            type="button"
            onClick={onCloseChat}
            aria-label="Fermer la discussion"
            title="Fermer la discussion (Échap)"
            className="hidden lg:flex w-9 h-9 rounded-full items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#E2E8F0] dark:hover:bg-[#2A3942] transition-colors"
          >
            <X className="w-[18px] h-[18px]" />
          </button>
        </div>
      </header>

      {/* Pinned Message Banner */}
      {pinnedMsg && (
        <div className="px-4 py-2 bg-white/95 dark:bg-[#182229] border-b border-[#E2E8F0] dark:border-[#222E35] flex items-center justify-between gap-3 z-10">
          <button
            type="button"
            onClick={() => onJumpToMessage(pinnedMsg.id)}
            className="flex-1 min-w-0 flex items-center gap-2 text-left"
          >
            <Pin className="w-3.5 h-3.5 text-[#087F69] dark:text-[#00A884] shrink-0" />
            <span className="text-xs font-semibold text-[#087F69] dark:text-[#00A884] shrink-0">
              Épinglé :
            </span>
            <span className="text-xs text-[#172B3A] dark:text-[#E9EDEF] truncate">
              {pinnedMsg.text || pinnedMsg.attachment?.caption || pinnedMsg.attachment?.fileName || 'Message'}
            </span>
          </button>
          <button
            type="button"
            onClick={onUnpinMessage}
            aria-label="Désépingler le message"
            className="w-7 h-7 rounded-full flex items-center justify-center text-[#667085] hover:bg-[#F3F5F6] dark:hover:bg-[#2A3942]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Message Thread */}
      <div
        className={`flex-1 overflow-y-auto custom-scrollbar px-4 sm:px-8 lg:px-14 py-5 space-y-2 chat-wallpaper-${wallpaper}`}
      >
        <div className="flex justify-center mb-4">
          <div className="max-w-md px-3.5 py-1.5 rounded-lg bg-[#DDF7E5]/90 dark:bg-[#182229]/90 text-[#172B3A] dark:text-[#00A884] text-[12px] text-center shadow-xs inline-flex items-center gap-1.5">
            <Lock className="w-3 h-3 shrink-0 text-[#087F69]" aria-hidden="true" />
            <span>Les messages et appels MasoloApp sont chiffrés de bout en bout.</span>
          </div>
        </div>

        {activeMessages.map((msg) => {
          const isOutgoing = msg.senderId === 'me';
          const dateLabel = msg.dateLabel ?? 'Aujourd’hui';
          const showDateDivider = dateLabel !== lastDateLabel;
          lastDateLabel = dateLabel;
          const isHighlighted = highlightedMessageId === msg.id;

          return (
            <div key={msg.id}>
              {showDateDivider && (
                <div className="flex justify-center my-4">
                  <span className="px-3 py-1 rounded-lg bg-white/90 dark:bg-[#182229]/90 text-[12px] font-medium text-[#667085] dark:text-[#8696A0] shadow-xs">
                    {dateLabel}
                  </span>
                </div>
              )}

              <div
                ref={(el) => {
                  msgRefs.current[msg.id] = el;
                }}
                className={`group flex items-end gap-2 ${
                  isOutgoing ? 'justify-end' : 'justify-start'
                } ${isHighlighted ? 'ring-2 ring-[#087F69] dark:ring-[#00A884] rounded-xl p-1 bg-[#087F69]/10' : ''}`}
              >
                {/* Hover action bar (left of outgoing) */}
                {!msg.deleted && isOutgoing && (
                  <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-0.5 self-center bg-white/95 dark:bg-[#202C33]/95 rounded-lg px-1 py-0.5 shadow-xs border border-[#E2E8F0] dark:border-[#2A3942]">
                    <button
                      type="button"
                      onClick={() =>
                        setActiveReactionMsgId(activeReactionMsgId === msg.id ? null : msg.id)
                      }
                      aria-label="Réagir au message"
                      className="w-7 h-7 rounded flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#F3F5F6] dark:hover:bg-[#2A3942]"
                    >
                      <Smile className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReplyingTo(msg);
                        setEditingMessage(null);
                        textareaRef.current?.focus();
                      }}
                      aria-label="Répondre au message"
                      className="w-7 h-7 rounded flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#F3F5F6] dark:hover:bg-[#2A3942]"
                    >
                      <Reply className="w-3.5 h-3.5" />
                    </button>
                    {msg.kind === 'text' && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMessage(msg);
                          setReplyingTo(null);
                          onDraftChange(conversation.id, msg.text);
                          textareaRef.current?.focus();
                        }}
                        aria-label="Modifier le message"
                        className="w-7 h-7 rounded flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#F3F5F6] dark:hover:bg-[#2A3942]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onForwardMessage(msg)}
                      aria-label="Transférer le message"
                      className="w-7 h-7 rounded flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#F3F5F6] dark:hover:bg-[#2A3942]"
                    >
                      <Forward className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onPinMessage(msg.id)}
                      aria-label="Épingler le message"
                      className="w-7 h-7 rounded flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#F3F5F6] dark:hover:bg-[#2A3942]"
                    >
                      <Pin className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleStar(msg.id)}
                      aria-label={msg.starred ? 'Retirer des favoris' : 'Marquer favori'}
                      className="w-7 h-7 rounded flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#F3F5F6] dark:hover:bg-[#2A3942]"
                    >
                      <Star className={`w-3.5 h-3.5 ${msg.starred ? 'fill-amber-400 text-amber-500' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyMessage(msg)}
                      aria-label="Copier le message"
                      className="w-7 h-7 rounded flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#F3F5F6] dark:hover:bg-[#2A3942]"
                    >
                      {copiedId === msg.id ? <Check className="w-3.5 h-3.5 text-[#087F69]" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRequestDeleteMessage(msg)}
                      aria-label="Supprimer le message"
                      className="w-7 h-7 rounded flex items-center justify-center text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Bubble */}
                <div
                  className={`relative max-w-[82%] sm:max-w-[68%] lg:max-w-[60%] rounded-xl px-3 py-2 shadow-xs ${
                    msg.kind === 'sticker' && !msg.deleted
                      ? 'bg-transparent shadow-none px-1 py-0.5'
                      : isOutgoing
                      ? 'bg-[#DDF7E5] dark:bg-[#005C4B] text-[#172B3A] dark:text-[#E9EDEF] rounded-tr-xs'
                      : 'bg-white dark:bg-[#202C33] text-[#172B3A] dark:text-[#E9EDEF] rounded-tl-xs'
                  }`}
                >
                  {/* Quick reaction popover */}
                  {activeReactionMsgId === msg.id && (
                    <div
                      role="toolbar"
                      aria-label="Choisir une réaction"
                      className={`absolute -top-11 z-20 flex items-center gap-1 px-2 py-1 rounded-full bg-white dark:bg-[#233138] shadow-md border border-[#E2E8F0] dark:border-[#313D45] ${
                        isOutgoing ? 'right-0' : 'left-0'
                      }`}
                    >
                      {QUICK_EMOJIS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => {
                            onToggleReaction(msg.id, emoji);
                            setActiveReactionMsgId(null);
                          }}
                          className="w-7 h-7 rounded-full hover:bg-[#F3F5F6] dark:hover:bg-[#2A3942] flex items-center justify-center text-base transition-transform hover:scale-110"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Forwarded badge */}
                  {msg.forwardedFrom && !msg.deleted && (
                    <div className="mb-0.5 inline-flex items-center gap-1 text-[11px] italic text-[#667085] dark:text-[#8696A0]">
                      <Forward className="w-3 h-3" />
                      <span>Transféré</span>
                    </div>
                  )}

                  {/* Group sender name */}
                  {conversation.isGroup && !isOutgoing && !msg.deleted && (
                    <div className="text-[12px] font-semibold text-[#087F69] dark:text-[#00A884] mb-0.5">
                      {msg.senderName}
                    </div>
                  )}

                  {/* Reply quote */}
                  {msg.replyTo && !msg.deleted && (
                    <div className="mb-1.5 rounded-lg bg-black/5 dark:bg-black/25 px-2.5 py-1.5 border-l-2 border-[#087F69]">
                      <div className="text-[11px] font-semibold text-[#087F69] dark:text-[#00A884]">
                        {msg.replyTo.senderName}
                      </div>
                      <div className="text-xs text-[#667085] dark:text-[#AEBAC1] line-clamp-1">
                        {msg.replyTo.previewText}
                      </div>
                    </div>
                  )}

                  {/* Content by kind */}
                  {msg.deleted ? (
                    <p className="text-[13.5px] italic text-[#667085] dark:text-[#8696A0]">
                      Ce message a été supprimé
                    </p>
                  ) : msg.kind === 'sticker' ? (
                    <div className="text-5xl leading-none py-1 select-none" aria-label="Sticker">
                      {msg.attachment?.stickerEmoji ?? msg.text ?? '✨'}
                    </div>
                  ) : msg.kind === 'image' && msg.attachment?.url ? (
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenLightbox(msg.attachment!.url!, msg.attachment?.caption, 'image')}
                        className="block rounded-lg overflow-hidden focus-visible:outline-2 focus-visible:outline-[#087F69]"
                      >
                        <img
                          src={msg.attachment.url}
                          alt={msg.attachment.caption ?? 'Image partagée'}
                          referrerPolicy="no-referrer"
                          className="max-h-72 w-full object-cover rounded-lg hover:opacity-95 transition-opacity"
                        />
                      </button>
                      {(msg.attachment.caption || msg.text) && (
                        <p className="text-[14px] leading-relaxed">
                          {msg.translation && !msg.translation.showingOriginal
                            ? msg.translation.translatedText
                            : msg.attachment.caption || msg.text}
                        </p>
                      )}
                    </div>
                  ) : msg.kind === 'video' && msg.attachment?.url ? (
                    <div className="space-y-1.5">
                      <video
                        src={msg.attachment.url}
                        controls
                        className="max-h-72 w-full rounded-lg bg-black"
                      />
                      {msg.attachment.caption && (
                        <p className="text-[13px]">{msg.attachment.caption}</p>
                      )}
                    </div>
                  ) : msg.kind === 'voice' ? (
                    <VoiceNotePlayer
                      url={msg.attachment?.url}
                      durationSec={msg.attachment?.durationSec ?? 12}
                      waveform={msg.attachment?.waveform ?? [30, 50, 75, 45, 80, 60, 40, 65, 50, 35]}
                      transcription={msg.attachment?.transcription}
                      transcribing={transcribingMessageIds.includes(msg.id)}
                      onTranscribe={() => void onTranscribeVoice(msg.id)}
                      isOutgoing={isOutgoing}
                    />
                  ) : msg.kind === 'document' && msg.attachment ? (
                    <div className="flex items-center gap-3 p-2 rounded-lg bg-black/5 dark:bg-black/20 min-w-[230px]">
                      <div className="w-10 h-10 rounded-lg bg-[#087F69]/15 dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884] flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium truncate">
                          {msg.attachment.fileName}
                        </div>
                        <div className="text-[11px] text-[#667085] dark:text-[#8696A0]">
                          {msg.attachment.fileSize ?? 'Document'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (msg.attachment?.url) {
                            const a = document.createElement('a');
                            a.href = msg.attachment.url;
                            a.download = msg.attachment.fileName ?? 'document';
                            a.click();
                          } else {
                            const blob = new Blob(
                              [`Document partagé via MasoloApp : ${msg.attachment?.fileName}`],
                              { type: 'text/plain;charset=utf-8' }
                            );
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = msg.attachment?.fileName ?? 'document.txt';
                            a.click();
                            URL.revokeObjectURL(url);
                          }
                        }}
                        aria-label={`Télécharger ${msg.attachment.fileName}`}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-black/10 dark:hover:bg-white/10"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                    </div>
                  ) : msg.kind === 'poll' && msg.poll ? (
                    <div className="min-w-[250px] sm:min-w-[290px] space-y-2.5 py-0.5">
                      <div className="font-semibold text-[14.5px] leading-snug">
                        {msg.poll.question}
                      </div>
                      <div className="space-y-2">
                        {(() => {
                          const totalVotes = msg.poll.options.reduce(
                            (sum, o) => sum + o.voterIds.length,
                            0
                          );
                          return msg.poll.options.map((opt) => {
                            const votedByMe = opt.voterIds.includes('me');
                            const pct =
                              totalVotes > 0
                                ? Math.round((opt.voterIds.length / totalVotes) * 100)
                                : 0;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => onVotePoll(msg.id, opt.id)}
                                className={`w-full text-left rounded-lg p-2 border transition-colors ${
                                  votedByMe
                                    ? 'border-[#087F69] dark:border-[#00A884] bg-[#087F69]/10 dark:bg-[#00A884]/15'
                                    : 'border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 text-[13px]">
                                  <span className="font-medium flex items-center gap-2">
                                    <span
                                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                        votedByMe
                                          ? 'bg-[#087F69] dark:bg-[#00A884] border-transparent text-white dark:text-[#111B21]'
                                          : 'border-[#8696A0]'
                                      }`}
                                    >
                                      {votedByMe && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                                    </span>
                                    <span>{opt.label}</span>
                                  </span>
                                  <span className="text-xs text-[#667085] dark:text-[#AEBAC1] tabular-nums shrink-0">
                                    {opt.voterIds.length} ({pct}%)
                                  </span>
                                </div>
                                <div className="mt-1.5 h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                                  <div
                                    className="h-full rounded-full bg-[#087F69] dark:bg-[#00A884] transition-all duration-300"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </button>
                            );
                          });
                        })()}
                      </div>
                    </div>
                  ) : (
                    <p className="text-[14.5px] leading-[1.45] whitespace-pre-wrap break-words">
                      {msg.translation && !msg.translation.showingOriginal
                        ? msg.translation.translatedText
                        : renderTextWithMentions(msg.text)}
                    </p>
                  )}

                  {/* Translation status, metadata & error block */}
                  {!msg.deleted && getTranslatableText(msg).length > 0 && (
                    <>
                      {translatingMessageIds.includes(msg.id) && (
                        <div className="mt-1.5 pt-1.5 border-t border-black/8 dark:border-white/10 flex items-center gap-1.5 text-[11.5px] text-[#087F69] dark:text-[#00A884]">
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          <span>Traduction en cours…</span>
                        </div>
                      )}

                      {!translatingMessageIds.includes(msg.id) && translationErrors[msg.id] && (
                        <div className="mt-1.5 pt-1.5 border-t border-black/8 dark:border-white/10 flex items-center justify-between gap-2 text-[11.5px] text-red-600 dark:text-red-400">
                          <span>{translationErrors[msg.id]}</span>
                          <button
                            type="button"
                            onClick={() => onTranslateMessage(msg.id)}
                            className="font-semibold underline shrink-0"
                          >
                            Réessayer
                          </button>
                        </div>
                      )}

                      {!translatingMessageIds.includes(msg.id) && msg.translation && (
                        <div className="mt-1.5 pt-1.5 border-t border-black/8 dark:border-white/10 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11.5px] text-[#667085] dark:text-[#8696A0]">
                          <span>
                            {msg.translation.showingOriginal
                              ? 'Texte original'
                              : `Traduit de ${msg.translation.detectedLanguage} · ${LANGUAGE_LABELS[msg.translation.targetLanguage]}`}
                          </span>
                          <button
                            type="button"
                            onClick={() => onToggleTranslationView(msg.id)}
                            className="font-medium text-[#087F69] dark:text-[#00A884] hover:underline"
                          >
                            {msg.translation.showingOriginal
                              ? 'Voir la traduction'
                              : 'Afficher l’original'}
                          </button>
                        </div>
                      )}
                    </>
                  )}

                  {/* Footer metadata */}
                  <div className="mt-1 flex items-center justify-between gap-3 text-[11px] text-[#667085] dark:text-[#AEBAC1] select-none">
                    <div>
                      {!isOutgoing &&
                        !msg.deleted &&
                        getTranslatableText(msg).length > 0 &&
                        !msg.translation &&
                        !translatingMessageIds.includes(msg.id) && (
                          <button
                            type="button"
                            onClick={() => onTranslateMessage(msg.id)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#087F69] dark:text-[#00A884] hover:underline"
                          >
                            <Languages className="w-3 h-3" aria-hidden="true" />
                            <span>Traduire</span>
                          </button>
                        )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {msg.editedAt && !msg.deleted && (
                        <span className="italic text-[10px]">Modifié</span>
                      )}
                      {msg.starred && !msg.deleted && (
                        <Star className="w-3 h-3 fill-amber-400 text-amber-500" aria-label="Message favori" />
                      )}
                      <span className="tabular-nums">{formatTime24(msg.timestamp)}</span>
                      {isOutgoing && !msg.deleted && (
                        <span>
                          {msg.status === 'pending' ? (
                            <Clock className="w-3.5 h-3.5 text-amber-600" aria-label="En attente hors-ligne" />
                          ) : msg.status === 'read' ? (
                            <CheckCheck className="w-3.5 h-3.5 text-[#087F69] dark:text-[#53BDEB]" aria-label="Lu" />
                          ) : msg.status === 'delivered' ? (
                            <CheckCheck className="w-3.5 h-3.5" aria-label="Distribué" />
                          ) : (
                            <Check className="w-3.5 h-3.5" aria-label="Envoyé" />
                          )}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Reactions strip */}
                  {msg.reactions.length > 0 && !msg.deleted && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {msg.reactions.map((reaction) => {
                        const reactedByMe = reaction.userIds.includes('me');
                        return (
                          <button
                            key={reaction.emoji}
                            type="button"
                            onClick={() => onToggleReaction(msg.id, reaction.emoji)}
                            aria-label={`Réaction ${reaction.emoji}, ${reaction.userIds.length}`}
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-xs border transition-colors tabular-nums ${
                              reactedByMe
                                ? 'bg-[#DDF7E5] dark:bg-[#00A884]/25 border-[#087F69]/40 text-[#172B3A] dark:text-[#E9EDEF]'
                                : 'bg-[#F3F5F6] dark:bg-[#2A3942] border-transparent text-[#667085] dark:text-[#AEBAC1]'
                            }`}
                          >
                            <span>{reaction.emoji}</span>
                            {reaction.userIds.length > 1 && (
                              <span className="text-[11px] font-medium">{reaction.userIds.length}</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Hover action bar (right of incoming) */}
                {!msg.deleted && !isOutgoing && (
                  <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-0.5 self-center bg-white/95 dark:bg-[#202C33]/95 rounded-lg px-1 py-0.5 shadow-xs border border-[#E2E8F0] dark:border-[#2A3942]">
                    <button
                      type="button"
                      onClick={() =>
                        setActiveReactionMsgId(activeReactionMsgId === msg.id ? null : msg.id)
                      }
                      aria-label="Réagir au message"
                      className="w-7 h-7 rounded flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#F3F5F6] dark:hover:bg-[#2A3942]"
                    >
                      <Smile className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReplyingTo(msg);
                        setEditingMessage(null);
                        textareaRef.current?.focus();
                      }}
                      aria-label="Répondre au message"
                      className="w-7 h-7 rounded flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#F3F5F6] dark:hover:bg-[#2A3942]"
                    >
                      <Reply className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onForwardMessage(msg)}
                      aria-label="Transférer le message"
                      className="w-7 h-7 rounded flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#F3F5F6] dark:hover:bg-[#2A3942]"
                    >
                      <Forward className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onPinMessage(msg.id)}
                      aria-label="Épingler le message"
                      className="w-7 h-7 rounded flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#F3F5F6] dark:hover:bg-[#2A3942]"
                    >
                      <Pin className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleStar(msg.id)}
                      aria-label={msg.starred ? 'Retirer des favoris' : 'Marquer favori'}
                      className="w-7 h-7 rounded flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#F3F5F6] dark:hover:bg-[#2A3942]"
                    >
                      <Star className={`w-3.5 h-3.5 ${msg.starred ? 'fill-amber-400 text-amber-500' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyMessage(msg)}
                      aria-label="Copier le message"
                      className="w-7 h-7 rounded flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#F3F5F6] dark:hover:bg-[#2A3942]"
                    >
                      {copiedId === msg.id ? <Check className="w-3.5 h-3.5 text-[#087F69]" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                    {getTranslatableText(msg).length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          msg.translation
                            ? onToggleTranslationView(msg.id)
                            : onTranslateMessage(msg.id)
                        }
                        aria-label="Traduire ce message"
                        title="Traduire"
                        className="w-7 h-7 rounded flex items-center justify-center text-[#087F69] dark:text-[#00A884] hover:bg-[#F3F5F6] dark:hover:bg-[#2A3942]"
                      >
                        <Languages className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRequestDeleteMessage(msg)}
                      aria-label="Masquer le message"
                      className="w-7 h-7 rounded flex items-center justify-center text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {/* Typing indicator */}
        {isTyping && (
          <div className="flex justify-start">
            <div className="rounded-xl rounded-tl-xs px-3.5 py-2.5 bg-white dark:bg-[#202C33] shadow-xs flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#8696A0] animate-bounce [animation-delay:-0.2s]" />
              <span className="w-2 h-2 rounded-full bg-[#8696A0] animate-bounce [animation-delay:-0.1s]" />
              <span className="w-2 h-2 rounded-full bg-[#8696A0] animate-bounce" />
            </div>
          </div>
        )}

        <div ref={threadEndRef} />
      </div>

      {/* Edit or Reply Banner */}
      {(replyingTo || editingMessage) && (
        <div className="px-4 py-2 bg-[#F3F5F6] dark:bg-[#202C33] border-t border-[#E2E8F0] dark:border-[#222E35] flex items-center justify-between gap-3">
          <div className="flex-1 min-w-0 rounded-lg bg-white dark:bg-[#111B21] px-3 py-1.5 border-l-4 border-[#087F69]">
            <div className="text-xs font-semibold text-[#087F69] dark:text-[#00A884]">
              {editingMessage
                ? 'Modification du message'
                : `Réponse à ${replyingTo?.senderId === 'me' ? 'Vous' : replyingTo?.senderName}`}
            </div>
            <div className="text-xs text-[#667085] dark:text-[#8696A0] truncate">
              {editingMessage
                ? editingMessage.text
                : replyingTo?.text ||
                  replyingTo?.attachment?.caption ||
                  replyingTo?.attachment?.fileName ||
                  'Message'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (editingMessage) onDraftChange(conversation.id, '');
              setReplyingTo(null);
              setEditingMessage(null);
            }}
            aria-label="Annuler"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#E2E8F0] dark:hover:bg-[#2A3942]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Composer Bar */}
      <footer className="relative px-3 sm:px-4 py-2.5 bg-[#F3F5F6] dark:bg-[#202C33] border-t border-[#E2E8F0] dark:border-[#222E35] shrink-0">
        {/* Mention @ autocomplete */}
        {mentionCandidates.length > 0 && (
          <div
            role="listbox"
            aria-label="Mentionner un participant"
            className="absolute bottom-16 left-16 z-30 w-64 py-1.5 rounded-xl bg-white dark:bg-[#233138] shadow-lg border border-[#E2E8F0] dark:border-[#313D45]"
          >
            {mentionCandidates.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleInsertMention(p.username!)}
                className="w-full px-3 py-2 flex items-center gap-2 text-left text-xs hover:bg-[#F3F5F6] dark:hover:bg-[#182229]"
              >
                <span className="font-semibold text-[#172B3A] dark:text-[#E9EDEF]">{p.name}</span>
                <span className="text-[#087F69] dark:text-[#00A884]">@{p.username}</span>
              </button>
            ))}
          </div>
        )}

        {/* Emoji & Sticker Picker Popover */}
        {showEmojiPicker && (
          <div
            role="dialog"
            aria-label="Sélecteur d’émojis et stickers"
            className="absolute bottom-16 left-3 z-30 w-72 p-3 rounded-xl bg-white dark:bg-[#233138] shadow-lg border border-[#E2E8F0] dark:border-[#313D45] space-y-2.5"
          >
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setPickerTab('emojis')}
                className={`flex-1 py-1 rounded-lg text-xs font-semibold ${
                  pickerTab === 'emojis'
                    ? 'bg-[#DDF7E5] text-[#087F69]'
                    : 'bg-[#F3F5F6] dark:bg-[#182229] text-[#667085]'
                }`}
              >
                Émojis
              </button>
              <button
                type="button"
                onClick={() => setPickerTab('stickers')}
                className={`flex-1 py-1 rounded-lg text-xs font-semibold ${
                  pickerTab === 'stickers'
                    ? 'bg-[#DDF7E5] text-[#087F69]'
                    : 'bg-[#F3F5F6] dark:bg-[#182229] text-[#667085]'
                }`}
              >
                Stickers
              </button>
            </div>

            {pickerTab === 'emojis' ? (
              <div className="grid grid-cols-6 gap-1">
                {PICKER_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      onDraftChange(conversation.id, draftValue + emoji);
                      textareaRef.current?.focus();
                    }}
                    className="h-9 rounded-lg hover:bg-[#F3F5F6] dark:hover:bg-[#2A3942] text-lg flex items-center justify-center"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-1.5">
                {STICKERS.map((st) => (
                  <button
                    key={st.label}
                    type="button"
                    onClick={() => {
                      onSendMessage({
                        text: st.label,
                        kind: 'sticker',
                        attachment: { stickerEmoji: st.emoji },
                      });
                      setShowEmojiPicker(false);
                    }}
                    className="p-2 rounded-xl hover:bg-[#F3F5F6] dark:hover:bg-[#2A3942] flex flex-col items-center gap-0.5"
                  >
                    <span className="text-2xl">{st.emoji}</span>
                    <span className="text-[10px] text-[#667085] dark:text-[#AEBAC1]">{st.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Attachment Menu Popover */}
        {showAttachMenu && (
          <div
            role="menu"
            aria-label="Ajouter une pièce jointe"
            className="absolute bottom-16 left-12 z-30 w-64 py-2 rounded-xl bg-white dark:bg-[#233138] shadow-lg border border-[#E2E8F0] dark:border-[#313D45] text-sm text-[#172B3A] dark:text-[#E9EDEF]"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => imageInputRef.current?.click()}
              className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-[#F3F5F6] dark:hover:bg-[#182229] text-left"
            >
              <ImageIcon className="w-4 h-4 text-[#087F69] dark:text-[#00A884]" />
              <span>Photo (compression auto)</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => docMediaInputRef.current?.click()}
              className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-[#F3F5F6] dark:hover:bg-[#182229] text-left"
            >
              <FileText className="w-4 h-4 text-indigo-600" />
              <span>Vidéo, Audio ou Document</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onSendMessage({
                  text: '',
                  kind: 'image',
                  attachment: {
                    url: ASSETS.officePhoto,
                    caption: 'Point rapide depuis le studio',
                  },
                });
                setShowAttachMenu(false);
              }}
              className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-[#F3F5F6] dark:hover:bg-[#182229] text-left"
            >
              <ImageIcon className="w-4 h-4 text-sky-600" />
              <span>Photo galerie studio</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setShowAttachMenu(false);
                onOpenPollModal();
              }}
              className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-[#F3F5F6] dark:hover:bg-[#182229] text-left"
            >
              <BarChart2 className="w-4 h-4 text-amber-600" />
              <span>Créer un sondage</span>
            </button>
          </div>
        )}

        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => void handleImageUpload(e)}
          className="hidden"
          aria-hidden="true"
        />
        <input
          ref={docMediaInputRef}
          type="file"
          accept="video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.txt"
          onChange={(e) => void handleGenericMediaUpload(e)}
          className="hidden"
          aria-hidden="true"
        />

        {conversation.blocked ? (
          <div className="px-4 py-2.5 rounded-xl bg-white dark:bg-[#2A3942] text-center text-xs font-medium text-[#667085] dark:text-[#AEBAC1]">
            Vous avez bloqué ce contact. Ouvrez ses informations pour le débloquer avant d’envoyer un message.
          </div>
        ) : recordedPreview ? (
          <div className="flex items-center justify-between gap-3 px-3 py-1.5 rounded-xl bg-white dark:bg-[#2A3942]">
            <button
              type="button"
              onClick={() => {
                setRecordedPreview(null);
                setRecordSeconds(0);
              }}
              aria-label="Supprimer l’enregistrement"
              className="w-9 h-9 rounded-full flex items-center justify-center text-red-500 hover:bg-red-50"
            >
              <Trash2 className="w-5 h-5" />
            </button>
            <audio src={recordedPreview.dataUrl} controls className="h-8 flex-1 max-w-xs" />
            <button
              type="button"
              onClick={() => void sendRecordedVoice()}
              aria-label="Envoyer la note vocale"
              className="w-10 h-10 rounded-full bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] flex items-center justify-center"
            >
              <SendHorizontal className="w-4 h-4" />
            </button>
          </div>
        ) : recording ? (
          <div className="flex items-center justify-between gap-3 px-3 py-1.5 rounded-xl bg-white dark:bg-[#2A3942]">
            <button
              type="button"
              onClick={() => {
                setRecording(false);
                setRecordSeconds(0);
                if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
                  mediaRecorderRef.current.onstop = null;
                  mediaRecorderRef.current.stop();
                }
              }}
              aria-label="Annuler l’enregistrement vocal"
              className="w-9 h-9 rounded-full flex items-center justify-center text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
            >
              <Trash2 className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 text-sm font-medium text-[#172B3A] dark:text-[#E9EDEF] tabular-nums">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" aria-hidden="true" />
              <span>Enregistrement vocal · {formatDuration(recordSeconds)}</span>
            </div>

            <button
              type="button"
              onClick={stopRecordingForPreview}
              aria-label="Arrêter et préécouter"
              className="w-10 h-10 rounded-full bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] flex items-center justify-center hover:opacity-95"
            >
              <Square className="w-4 h-4 fill-current" />
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {!draftValue.trim() && conversation.messages.some((m) => !m.deleted && m.text.trim()) && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {smartReplies.length === 0 ? (
                  <button
                    type="button"
                    disabled={loadingSmartReplies}
                    onClick={() => void handleFetchSmartReplies()}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#2A3942] border border-[#E2E8F0] dark:border-[#313D45] text-[11px] font-medium text-[#087F69] dark:text-[#00A884] inline-flex items-center gap-1.5 hover:bg-[#DDF7E5]/60 dark:hover:bg-[#00A884]/15 whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    {loadingSmartReplies ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Sparkles className="w-3 h-3" />
                    )}
                    <span>{loadingSmartReplies ? 'Suggestions…' : 'Suggestions IA'}</span>
                  </button>
                ) : (
                  <>
                    {smartReplies.map((reply) => (
                      <button
                        key={reply}
                        type="button"
                        onClick={() => {
                          onDraftChange(conversation.id, reply);
                          setSmartReplies([]);
                          window.setTimeout(() => textareaRef.current?.focus(), 20);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#2A3942] border border-[#087F69]/30 dark:border-[#00A884]/30 text-xs text-[#172B3A] dark:text-[#E9EDEF] hover:bg-[#DDF7E5] dark:hover:bg-[#00A884]/20 whitespace-nowrap shrink-0 transition-colors"
                      >
                        {reply}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setSmartReplies([])}
                      aria-label="Masquer les suggestions"
                      className="w-6 h-6 rounded-lg flex items-center justify-center text-[#667085] hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            )}

            <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowEmojiPicker((v) => !v);
                setShowAttachMenu(false);
              }}
              aria-label="Insérer un émoji ou sticker"
              aria-expanded={showEmojiPicker}
              className="w-10 h-10 rounded-full flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#E2E8F0] dark:hover:bg-[#2A3942] shrink-0"
            >
              <Smile className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => {
                setShowAttachMenu((v) => !v);
                setShowEmojiPicker(false);
              }}
              aria-label="Joindre un fichier ou sondage"
              aria-expanded={showAttachMenu}
              className="w-10 h-10 rounded-full flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#E2E8F0] dark:hover:bg-[#2A3942] shrink-0"
            >
              <Paperclip className="w-5 h-5" />
            </button>

            <div className="flex-1 min-w-0 bg-white dark:bg-[#2A3942] rounded-xl px-3.5 py-2 flex items-center gap-2 border border-transparent focus-within:border-[#087F69]/50 dark:focus-within:border-[#00A884]/50">
              <textarea
                ref={textareaRef}
                rows={1}
                value={draftValue}
                onChange={handleTextareaChange}
                onKeyDown={handleKeyDown}
                placeholder="Écrire un message (ou @mention)"
                aria-label="Écrire un message"
                className="w-full max-h-[120px] resize-none bg-transparent text-[14.5px] text-[#172B3A] dark:text-[#E9EDEF] placeholder:text-[#667085] dark:placeholder:text-[#8696A0] focus:outline-none leading-5"
              />
              {draftValue.trim().length > 3 && (
                <button
                  type="button"
                  disabled={polishingAi}
                  onClick={() => void handlePolishWithAi()}
                  title="Reformuler avec l’Assistant IA Gemini"
                  aria-label="Reformuler avec l’IA"
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[#087F69] dark:text-[#00A884] hover:bg-[#DDF7E5] dark:hover:bg-[#00A884]/20 shrink-0"
                >
                  {polishingAi ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
            </div>

            {draftValue.trim() ? (
              <button
                type="button"
                onClick={() => void handleSendText()}
                aria-label={editingMessage ? 'Valider la modification' : 'Envoyer le message'}
                className="w-10 h-10 rounded-full bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] flex items-center justify-center shrink-0 hover:opacity-95 transition-opacity"
              >
                <SendHorizontal className="w-5 h-5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startVoiceRecording()}
                aria-label="Enregistrer un message vocal"
                className="w-10 h-10 rounded-full flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#E2E8F0] dark:hover:bg-[#2A3942] shrink-0"
              >
                <Mic className="w-5 h-5" />
              </button>
            )}
            </div>
          </div>
        )}
      </footer>
    </section>
  );
}
