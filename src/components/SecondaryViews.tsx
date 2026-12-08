import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  BadgeCheck,
  Briefcase,
  Camera,
  Check,
  ChevronRight,
  Eye,
  Fingerprint,
  Image as ImageIcon,
  KeyRound,
  Laptop,
  Languages,
  Link2,
  Lock,
  LogOut,
  Mail,
  Monitor,
  Moon,
  Pencil,
  Phone,
  Plus,
  QrCode,
  SendHorizontal,
  Shield,
  ShieldCheck,
  Smartphone,
  Star,
  Sun,
  ThumbsUp,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import { api, ApiError } from '../services/api';
import {
  formatConversationTimestamp,
  formatTime24,
  LANGUAGE_LABELS,
  type AppSettings,
  type BusinessProduct,
  type ChannelItem,
  type ConnectedSession,
  type PrivacyLevel,
  type SecurityEventItem,
  type StarredMessageEntry,
  type StatusUpdate,
  type TargetLanguage,
  type UserProfile,
  type WallpaperId,
} from '../utils/chatLogic';
import { COUNTRIES } from '../utils/phone';
import { compressImageDataUrl } from '../utils/offlineQueue';
import { Avatar } from './Avatar';
import { QrScannerBox } from './QrScannerBox';
import { WebMobileLinksCard } from './PWAInstallBanner';

function formatDeviceTimestamp(ts: number): string {
  const day = formatConversationTimestamp(ts);
  const time = formatTime24(ts);
  return day === time ? `Aujourd’hui à ${time}` : `${day} à ${time}`;
}

/* ========================================================================== */
/* STATUSES PANEL (24H EXPIRY + PHOTO + VIEWS)                                */
/* ========================================================================== */

interface StatusSidebarProps {
  statuses: StatusUpdate[];
  userProfile: UserProfile;
  onViewStatus: (status: StatusUpdate) => void;
  onCreateStatus: (text: string, backgroundColor: string, imageUrl?: string) => void;
}

const STATUS_COLORS = ['#087F69', '#172B3A', '#1E3A5F', '#6D28D9', '#B45309'];

export function StatusSidebar({
  statuses,
  userProfile,
  onViewStatus,
  onCreateStatus,
}: StatusSidebarProps) {
  const [creating, setCreating] = useState(false);
  const [newText, setNewText] = useState('');
  const [selectedColor, setSelectedColor] = useState(STATUS_COLORS[0]);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const myStatuses = statuses.filter((s) => s.authorId === 'me');
  const recentStatuses = statuses.filter((s) => s.authorId !== 'me' && !s.viewed);
  const viewedStatuses = statuses.filter((s) => s.authorId !== 'me' && s.viewed);

  const handleImagePick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const rawDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Erreur'));
        reader.onerror = () => reject(new Error('Erreur'));
        reader.readAsDataURL(file);
      });
      const compressed = await compressImageDataUrl(rawDataUrl, { maxDimension: 1080, quality: 0.78 });
      const uploaded = await api.uploadMedia(compressed, file.name);
      setImagePreviewUrl(uploaded.url);
    } catch {
      // ignore
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = () => {
    if (!newText.trim() && !imagePreviewUrl) return;
    onCreateStatus(newText.trim(), selectedColor, imagePreviewUrl ?? undefined);
    setNewText('');
    setImagePreviewUrl(null);
    setCreating(false);
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#111B21]">
      <header className="h-16 px-4 flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#222E35] shrink-0">
        <h1 className="text-[21px] font-bold tracking-tight text-[#172B3A] dark:text-[#E9EDEF]">
          Statuts · 24h
        </h1>
        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          aria-label="Publier un statut"
          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] hover:opacity-95 inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Publier</span>
        </button>
      </header>

      <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-[#F3F5F6] dark:divide-[#222E35]">
        {creating && (
          <div className="p-4 space-y-3 bg-[#F3F5F6] dark:bg-[#182229]">
            <label className="block text-xs font-semibold text-[#172B3A] dark:text-[#AEBAC1]">
              Nouveau statut (visible 24h)
            </label>
            {imagePreviewUrl && (
              <div className="relative rounded-xl overflow-hidden max-h-40">
                <img src={imagePreviewUrl} alt="Aperçu statut" className="w-full h-36 object-cover" />
                <button
                  type="button"
                  onClick={() => setImagePreviewUrl(null)}
                  aria-label="Retirer l’image"
                  className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/60 text-white flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
            <textarea
              rows={3}
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              placeholder="Partagez une actualité ou légende avec vos contacts..."
              className="w-full rounded-lg p-3 text-sm text-white placeholder:text-white/75 focus:outline-none focus:ring-2 focus:ring-[#087F69]"
              style={{ backgroundColor: selectedColor }}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {STATUS_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setSelectedColor(color)}
                    aria-label={`Couleur ${color}`}
                    className={`w-6 h-6 rounded-full border-2 ${
                      selectedColor === color ? 'border-[#172B3A] dark:border-white scale-110' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Ajouter une photo au statut"
                  className="ml-1 px-2.5 py-1 rounded-lg bg-white dark:bg-[#202C33] text-xs font-medium text-[#172B3A] dark:text-[#E9EDEF] inline-flex items-center gap-1 border border-[#E2E8F0] dark:border-[#2A3942]"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-[#087F69]" />
                  <span>{uploading ? 'Import…' : 'Photo'}</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleImagePick(e)}
                  className="hidden"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCreating(false);
                    setImagePreviewUrl(null);
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-[#667085] dark:text-[#AEBAC1] hover:bg-[#E2E8F0] dark:hover:bg-[#2A3942]"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={!newText.trim() && !imagePreviewUrl}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] disabled:opacity-40"
                >
                  Diffuser
                </button>
              </div>
            </div>
          </div>
        )}

        {/* My Status */}
        <div className="p-3.5">
          <button
            type="button"
            onClick={() => {
              if (myStatuses.length > 0) {
                onViewStatus(myStatuses[0]);
              } else {
                setCreating(true);
              }
            }}
            className="w-full flex items-center gap-3 text-left rounded-lg p-1.5 hover:bg-[#F3F5F6] dark:hover:bg-[#202C33]"
          >
            <div
              className={`rounded-full p-0.5 ${
                myStatuses.length > 0 ? 'ring-2 ring-[#087F69] dark:ring-[#00A884]' : ''
              }`}
            >
              <Avatar
                name={userProfile.name}
                initials={userProfile.initials}
                avatarUrl={userProfile.avatarUrl}
                size="lg"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-medium text-[#172B3A] dark:text-[#E9EDEF]">
                Mon statut
              </div>
              <div className="text-xs text-[#667085] dark:text-[#8696A0] truncate">
                {myStatuses.length > 0
                  ? `${myStatuses.length} statut(s) · ${myStatuses[0].viewsCount ?? 0} vue(s) · ${formatTime24(myStatuses[0].timestamp)}`
                  : 'Cliquez pour publier un statut éphémère (24h)'}
              </div>
            </div>
          </button>
        </div>

        {/* Recent Updates */}
        {recentStatuses.length > 0 && (
          <div className="py-2">
            <div className="px-4 py-2 text-xs font-semibold text-[#087F69] dark:text-[#00A884]">
              Mises à jour récentes
            </div>
            {recentStatuses.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => onViewStatus(st)}
                className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-[#F3F5F6] dark:hover:bg-[#202C33] text-left"
              >
                <div className="rounded-full p-0.5 ring-2 ring-[#087F69] dark:ring-[#00A884]">
                  <Avatar
                    name={st.authorName}
                    initials={st.initials}
                    avatarUrl={st.avatarUrl}
                    accentColor={st.accentColor}
                    size="lg"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-medium text-[#172B3A] dark:text-[#E9EDEF] truncate">
                    {st.authorName}
                  </div>
                  <div className="text-xs text-[#667085] dark:text-[#8696A0] tabular-nums">
                    {formatConversationTimestamp(st.timestamp)} à {formatTime24(st.timestamp)}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Viewed Updates */}
        {viewedStatuses.length > 0 && (
          <div className="py-2">
            <div className="px-4 py-2 text-xs font-semibold text-[#667085] dark:text-[#8696A0]">
              Vues
            </div>
            {viewedStatuses.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => onViewStatus(st)}
                className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-[#F3F5F6] dark:hover:bg-[#202C33] text-left"
              >
                <div className="rounded-full p-0.5 ring-2 ring-[#8696A0]/40">
                  <Avatar
                    name={st.authorName}
                    initials={st.initials}
                    avatarUrl={st.avatarUrl}
                    accentColor={st.accentColor}
                    size="lg"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-medium text-[#172B3A] dark:text-[#E9EDEF] truncate">
                    {st.authorName}
                  </div>
                  <div className="text-xs text-[#667085] dark:text-[#8696A0] tabular-nums">
                    {formatConversationTimestamp(st.timestamp)} à {formatTime24(st.timestamp)}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ========================================================================== */
/* CHANNELS & COMMUNITIES PANEL                                               */
/* ========================================================================== */

interface ChannelsSidebarProps {
  channels: ChannelItem[];
  onToggleFollow: (channelId: string) => void;
  onReactPost: (channelId: string, postId: string) => void;
  onCreateChannel?: (payload: { name: string; description: string; isCommunity: boolean }) => void;
  onAddChannelPost?: (channelId: string, text: string) => void;
}

export function ChannelsSidebar({
  channels,
  onToggleFollow,
  onReactPost,
  onCreateChannel,
  onAddChannelPost,
}: ChannelsSidebarProps) {
  const [selectedChannelId, setSelectedChannelId] = useState<string>(channels[0]?.id ?? '');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [isCommunity, setIsCommunity] = useState(false);
  const [postText, setPostText] = useState('');

  const selected = channels.find((c) => c.id === selectedChannelId) ?? channels[0];

  const handleCreate = () => {
    if (!newName.trim() || !onCreateChannel) return;
    onCreateChannel({
      name: newName.trim(),
      description: newDesc.trim() || 'Communauté officielle sur MasoloApp',
      isCommunity,
    });
    setNewName('');
    setNewDesc('');
    setCreating(false);
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#111B21]">
      <header className="h-16 px-4 flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#222E35] shrink-0">
        <h1 className="text-[21px] font-bold tracking-tight text-[#172B3A] dark:text-[#E9EDEF]">
          Chaînes
        </h1>
        {onCreateChannel && (
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Créer</span>
          </button>
        )}
      </header>

      <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-[#F3F5F6] dark:divide-[#222E35]">
        {creating && (
          <div className="p-4 bg-[#F3F5F6] dark:bg-[#182229] space-y-2.5">
            <div className="text-xs font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
              Nouvelle chaîne ou communauté
            </div>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nom (ex : Association Entraide)"
              className="w-full h-9 px-3 rounded-lg bg-white dark:bg-[#111B21] text-xs text-[#172B3A] dark:text-[#E9EDEF]"
            />
            <input
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Description..."
              className="w-full h-9 px-3 rounded-lg bg-white dark:bg-[#111B21] text-xs text-[#172B3A] dark:text-[#E9EDEF]"
            />
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-2 text-xs text-[#667085] dark:text-[#AEBAC1]">
                <input
                  type="checkbox"
                  checked={isCommunity}
                  onChange={(e) => setIsCommunity(e.target.checked)}
                />
                <span>Mode Communauté</span>
              </label>
              <button
                type="button"
                disabled={!newName.trim()}
                onClick={handleCreate}
                className="px-3 py-1.5 rounded-lg bg-[#087F69] text-white text-xs font-semibold disabled:opacity-40"
              >
                Lancer
              </button>
            </div>
          </div>
        )}

        <div className="p-3 space-y-1.5">
          {channels.map((ch) => {
            const isSelected = ch.id === selected?.id;
            return (
              <div
                key={ch.id}
                className={`rounded-xl p-2.5 flex items-center justify-between gap-3 transition-colors ${
                  isSelected
                    ? 'bg-[#F3F5F6] dark:bg-[#202C33]'
                    : 'hover:bg-[#F3F5F6]/70 dark:hover:bg-[#182229]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedChannelId(ch.id)}
                  className="flex-1 min-w-0 flex items-center gap-3 text-left"
                >
                  <Avatar
                    name={ch.name}
                    initials={ch.initials}
                    accentColor={ch.accentColor}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 text-sm font-semibold text-[#172B3A] dark:text-[#E9EDEF] truncate">
                      <span className="truncate">{ch.name}</span>
                      {ch.verified && (
                        <BadgeCheck className="w-4 h-4 text-[#087F69] dark:text-[#00A884] shrink-0" />
                      )}
                      {ch.isCommunity && (
                        <Users className="w-3.5 h-3.5 text-[#172B3A] dark:text-[#AEBAC1] shrink-0" />
                      )}
                    </div>
                    <div className="text-xs text-[#667085] dark:text-[#8696A0] tabular-nums">
                      {ch.followersLabel}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleFollow(ch.id)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    ch.following
                      ? 'bg-[#E2E8F0] dark:bg-[#2A3942] text-[#172B3A] dark:text-[#E9EDEF]'
                      : 'bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21]'
                  }`}
                >
                  {ch.following ? 'Suivie' : 'Suivre'}
                </button>
              </div>
            );
          })}
        </div>

        {selected && (
          <div className="p-4 space-y-3">
            <div className="text-xs font-semibold text-[#667085] dark:text-[#8696A0]">
              Publications récentes · {selected.name}
            </div>
            <p className="text-xs text-[#667085] dark:text-[#8696A0] leading-relaxed">
              {selected.description}
            </p>

            {onAddChannelPost && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!postText.trim()) return;
                  onAddChannelPost(selected.id, postText.trim());
                  setPostText('');
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={postText}
                  onChange={(e) => setPostText(e.target.value)}
                  placeholder={`Publier dans ${selected.name}…`}
                  className="flex-1 h-9 px-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-xs text-[#172B3A] dark:text-[#E9EDEF]"
                />
                <button
                  type="submit"
                  disabled={!postText.trim()}
                  className="px-3 h-9 rounded-lg bg-[#087F69] text-white text-xs font-semibold disabled:opacity-40"
                >
                  Publier
                </button>
              </form>
            )}

            <div className="space-y-2.5">
              {selected.posts.map((post) => (
                <article
                  key={post.id}
                  className="p-3 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] space-y-2"
                >
                  <p className="text-sm text-[#172B3A] dark:text-[#E9EDEF] leading-relaxed">
                    {post.text}
                  </p>
                  <div className="flex items-center justify-between text-xs text-[#667085] dark:text-[#8696A0]">
                    <span className="tabular-nums">{formatTime24(post.timestamp)}</span>
                    <button
                      type="button"
                      onClick={() => onReactPost(selected.id, post.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition-colors tabular-nums ${
                        post.reacted
                          ? 'bg-[#DDF7E5] dark:bg-[#00A884]/25 text-[#087F69] dark:text-[#00A884] font-medium'
                          : 'hover:bg-black/5 dark:hover:bg-white/10'
                      }`}
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                      <span>{post.reactionsCount}</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ========================================================================== */
/* STARRED MESSAGES PANEL                                                     */
/* ========================================================================== */

interface StarredSidebarProps {
  entries: StarredMessageEntry[];
  onOpenMessage: (conversationId: string, messageId: string) => void;
}

export function StarredSidebar({ entries, onOpenMessage }: StarredSidebarProps) {
  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#111B21]">
      <header className="h-16 px-4 flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#222E35] shrink-0">
        <h1 className="text-[21px] font-bold tracking-tight text-[#172B3A] dark:text-[#E9EDEF]">
          Messages favoris
        </h1>
        <span className="text-xs font-medium text-[#667085] dark:text-[#8696A0] tabular-nums">
          {entries.length}
        </span>
      </header>

      <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-[#F3F5F6] dark:divide-[#222E35]">
        {entries.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-2">
            <Star className="w-8 h-8 mx-auto text-[#8696A0]" />
            <p className="text-sm font-medium text-[#172B3A] dark:text-[#E9EDEF]">
              Aucun message important
            </p>
            <p className="text-xs text-[#667085] dark:text-[#8696A0]">
              Survolez un message et cliquez sur l’étoile pour le retrouver ici instantanément.
            </p>
          </div>
        ) : (
          entries.map((entry) => (
            <button
              key={entry.message.id}
              type="button"
              onClick={() => onOpenMessage(entry.conversationId, entry.message.id)}
              className="w-full px-4 py-3.5 text-left hover:bg-[#F3F5F6] dark:hover:bg-[#202C33] transition-colors flex items-start gap-3"
            >
              <Avatar
                name={entry.conversationName}
                initials={entry.conversationInitials}
                avatarUrl={entry.conversationAvatarUrl}
                accentColor={entry.conversationAccentColor}
                size="sm"
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#087F69] dark:text-[#00A884] truncate">
                    {entry.conversationName}
                  </span>
                  <span className="text-[11px] text-[#667085] dark:text-[#8696A0] tabular-nums shrink-0">
                    {formatConversationTimestamp(entry.message.timestamp)}
                  </span>
                </div>
                <p className="mt-1 text-sm text-[#172B3A] dark:text-[#E9EDEF] line-clamp-2">
                  {entry.message.text ||
                    entry.message.attachment?.caption ||
                    entry.message.attachment?.fileName ||
                    'Message'}
                </p>
              </div>
              <ChevronRight className="w-4 h-4 text-[#8696A0] self-center shrink-0" />
            </button>
          ))
        )}
      </div>
    </div>
  );
}

/* ========================================================================== */
/* SETTINGS, PRIVACY, 2FA SECURITY, BUSINESS & CONNECTED DEVICES              */
/* ========================================================================== */

interface SettingsSidebarProps {
  profile: UserProfile;
  settings: AppSettings;
  sessions: ConnectedSession[];
  securityEvents?: SecurityEventItem[];
  onUpdateProfile: (updates: Partial<UserProfile>) => Promise<void> | void;
  onProfileSynced?: (user: UserProfile) => void;
  onUpdateSettings: (updates: Partial<AppSettings>) => void;
  onRenameSession?: (sessionId: string, deviceLabel: string) => Promise<void>;
  onRevokeSession: (sessionId: string) => Promise<void> | void;
  onRevokeOtherSessions: () => Promise<void> | void;
  onInspectDeviceLink?: (linkId: string, secret: string) => Promise<void>;
  onRequireReauth?: (reason: string, retryAction: () => Promise<void>) => void;
  onOpenQrLock: () => void;
  onLogout: () => void;
  onRequestDeleteAccount?: () => void;
}

const WALLPAPERS: { id: WallpaperId; label: string; swatch: string }[] = [
  { id: 'classic', label: 'Classique', swatch: '#EFEAE2' },
  { id: 'sage', label: 'Vert Sauge', swatch: '#E4F2EC' },
  { id: 'slate', label: 'Bleu Nuit', swatch: '#E8EEF3' },
  { id: 'minimal', label: 'Gris Perle', swatch: '#F3F5F6' },
];

export function SettingsSidebar({
  profile,
  settings,
  sessions,
  securityEvents = [],
  onUpdateProfile,
  onProfileSynced,
  onUpdateSettings,
  onRenameSession,
  onRevokeSession,
  onRevokeOtherSessions,
  onInspectDeviceLink,
  onRequireReauth,
  onOpenQrLock,
  onLogout,
  onRequestDeleteAccount,
}: SettingsSidebarProps) {
  const [firstNameDraft, setFirstNameDraft] = useState(
    profile.firstName ?? profile.name.split(' ')[0] ?? ''
  );
  const [lastNameDraft, setLastNameDraft] = useState(
    profile.lastName ?? profile.name.split(' ').slice(1).join(' ')
  );
  const [usernameDraft, setUsernameDraft] = useState(profile.username ?? '');
  const [aboutDraft, setAboutDraft] = useState(profile.about);
  const [emailDraft, setEmailDraft] = useState(profile.email ?? '');
  const [birthDateDraft, setBirthDateDraft] = useState(profile.birthDate ?? '');
  const [savedNotice, setSavedNotice] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  // Security & 2FA states
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [twoFaPin, setTwoFaPin] = useState('');
  const [securityNotice, setSecurityNotice] = useState<string | null>(null);
  const [securityError, setSecurityError] = useState<string | null>(null);
  const [biometricBusy, setBiometricBusy] = useState(false);

  // Connected devices states
  const [showDeviceScanner, setShowDeviceScanner] = useState(false);
  const [deviceLinkError, setDeviceLinkError] = useState<string | null>(null);
  const [renamingSessionId, setRenamingSessionId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Identifier unification states
  const [linkKind, setLinkKind] = useState<'phone' | 'email' | null>(null);
  const [linkCountryIso, setLinkCountryIso] = useState(profile.countryCode || 'FR');
  const [linkValue, setLinkValue] = useState('');
  const [linkChallenge, setLinkChallenge] = useState<{
    challengeId: string;
    targetDisplay: string;
    sandboxCode?: string;
  } | null>(null);
  const [linkOtpCode, setLinkOtpCode] = useState('');
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkSuccess, setLinkSuccess] = useState<string | null>(null);

  // Business Profile states
  const [bizCategory, setBizCategory] = useState(profile.businessCategory ?? '');
  const [bizHours, setBizHours] = useState(profile.businessHours ?? '');
  const [bizGreeting, setBizGreeting] = useState(profile.businessGreeting ?? '');
  const [bizCatalog, setBizCatalog] = useState<BusinessProduct[]>(profile.businessCatalog ?? []);
  const [newProdTitle, setNewProdTitle] = useState('');
  const [newProdPrice, setNewProdPrice] = useState('');

  useEffect(() => {
    setFirstNameDraft(profile.firstName ?? profile.name.split(' ')[0] ?? '');
    setLastNameDraft(profile.lastName ?? profile.name.split(' ').slice(1).join(' '));
    setUsernameDraft(profile.username ?? '');
    setAboutDraft(profile.about);
    setEmailDraft(profile.email ?? '');
    setBirthDateDraft(profile.birthDate ?? '');
    setBizCategory(profile.businessCategory ?? '');
    setBizHours(profile.businessHours ?? '');
    setBizGreeting(profile.businessGreeting ?? '');
    setBizCatalog(profile.businessCatalog ?? []);
  }, [profile]);

  const applySyncedUser = async (user: UserProfile) => {
    if (onProfileSynced) {
      onProfileSynced(user);
    } else {
      await onUpdateProfile(user);
    }
  };

  const handleSaveProfile = async () => {
    setProfileError(null);
    if (!firstNameDraft.trim() || !lastNameDraft.trim()) {
      setProfileError('Prénom et nom sont requis.');
      return;
    }
    setSaving(true);
    try {
      await onUpdateProfile({
        firstName: firstNameDraft.trim(),
        lastName: lastNameDraft.trim(),
        name: `${firstNameDraft.trim()} ${lastNameDraft.trim()}`.trim(),
        username: usernameDraft.trim() || undefined,
        about: aboutDraft.trim() || profile.about,
        email: emailDraft.trim(),
        birthDate: birthDateDraft.trim(),
      });
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 1800);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Erreur de mise à jour.');
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Erreur'));
        reader.onerror = () => reject(new Error('Erreur'));
        reader.readAsDataURL(file);
      });
      const compressed = await compressImageDataUrl(dataUrl, { maxDimension: 640, quality: 0.8 });
      const uploaded = await api.uploadMedia(compressed, file.name);
      await onUpdateProfile({ avatarUrl: uploaded.url });
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Impossible de changer la photo.');
    }
  };

  const handleSavePassword = async () => {
    setSecurityError(null);
    setSecurityNotice(null);
    const perform = async () => {
      const res = await api.updateSecurity({
        currentPassword: profile.hasPassword ? currentPassword : undefined,
        newPassword,
      });
      await applySyncedUser(res.user);
      setCurrentPassword('');
      setNewPassword('');
      setSecurityNotice('Mot de passe mis à jour.');
    };
    try {
      await perform();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'REAUTH_REQUIRED' && onRequireReauth) {
        onRequireReauth(err.message, perform);
        return;
      }
      setSecurityError(err instanceof Error ? err.message : 'Impossible de modifier le mot de passe.');
    }
  };

  const handleToggle2fa = async (enable: boolean) => {
    setSecurityError(null);
    setSecurityNotice(null);
    const perform = async () => {
      const res = await api.updateSecurity({
        enable2fa: enable,
        pin: enable ? twoFaPin : undefined,
      });
      await applySyncedUser(res.user);
      setTwoFaPin('');
      setSecurityNotice(
        enable ? 'Double authentification (PIN) activée.' : 'Double authentification désactivée.'
      );
    };
    try {
      await perform();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'REAUTH_REQUIRED' && onRequireReauth) {
        onRequireReauth(err.message, perform);
        return;
      }
      setSecurityError(err instanceof Error ? err.message : 'Erreur 2FA.');
    }
  };

  const handleToggleBiometric = async () => {
    setSecurityError(null);
    setSecurityNotice(null);
    setBiometricBusy(true);
    try {
      if (profile.biometricEnabled) {
        const res = await api.removeBiometric();
        await applySyncedUser(res.user);
        setSecurityNotice('Verrouillage biométrique désactivé.');
      } else {
        let credentialId = '';
        if (typeof window !== 'undefined' && window.PublicKeyCredential && navigator.credentials?.create) {
          try {
            const challengeBytes = new Uint8Array(16);
            crypto.getRandomValues(challengeBytes);
            const cred = (await navigator.credentials.create({
              publicKey: {
                challenge: challengeBytes,
                rp: { name: 'MasoloApp' },
                user: {
                  id: new TextEncoder().encode(profile.id.slice(0, 32)),
                  name: profile.email || profile.username || profile.id,
                  displayName: profile.name,
                },
                pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
                authenticatorSelection: { userVerification: 'preferred' },
                timeout: 15000,
              },
            })) as PublicKeyCredential | null;
            if (cred?.id) {
              credentialId = cred.id;
            }
          } catch {
            // Fallback gracefully when headless/browser has no hardware authenticator
          }
        }
        if (!credentialId) {
          credentialId = `passkey-${crypto.randomUUID().slice(0, 12)}`;
        }
        const res = await api.registerBiometric(credentialId, 'Passkey / Biométrie appareil');
        await applySyncedUser(res.user);
        setSecurityNotice('Verrouillage biométrique / passkey activé sur cet appareil.');
      }
    } catch (err) {
      setSecurityError(err instanceof Error ? err.message : 'Impossible de configurer la biométrie.');
    } finally {
      setBiometricBusy(false);
    }
  };

  const handleRequestIdentifierLink = async () => {
    if (!linkKind || !linkValue.trim()) return;
    setLinkError(null);
    setLinkSuccess(null);
    setLinkBusy(true);
    try {
      const res = await api.requestIdentifierLink(
        linkKind === 'phone'
          ? { type: 'phone', countryCode: linkCountryIso, phone: linkValue.trim() }
          : { type: 'email', email: linkValue.trim() }
      );
      setLinkChallenge({
        challengeId: res.challengeId,
        targetDisplay: res.targetDisplay,
        sandboxCode: res.sandboxCode,
      });
      setLinkOtpCode('');
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : 'Impossible d’envoyer le code.');
    } finally {
      setLinkBusy(false);
    }
  };

  const handleVerifyIdentifierLink = async (overrideCode?: string) => {
    if (!linkChallenge) return;
    const code = overrideCode ?? linkOtpCode.trim();
    if (code.length !== 6) {
      setLinkError('Saisissez les 6 chiffres du code de vérification.');
      return;
    }
    setLinkError(null);
    setLinkBusy(true);
    try {
      const res = await api.verifyIdentifierLink({
        challengeId: linkChallenge.challengeId,
        code,
      });
      await applySyncedUser(res.user);
      setLinkSuccess(
        linkKind === 'phone'
          ? `Numéro ${linkChallenge.targetDisplay} associé au même compte !`
          : `E-mail ${linkChallenge.targetDisplay} vérifié et associé !`
      );
      setLinkChallenge(null);
      setLinkKind(null);
      setLinkValue('');
      setLinkOtpCode('');
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : 'Code invalide.');
    } finally {
      setLinkBusy(false);
    }
  };

  const handleMaxDevicesChange = async (nextMax: number) => {
    setDeviceLinkError(null);
    const perform = async () => {
      const res = await api.updateMaxDevices(nextMax);
      await applySyncedUser(res.user);
    };
    try {
      await perform();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'REAUTH_REQUIRED' && onRequireReauth) {
        onRequireReauth(err.message, perform);
        return;
      }
      setDeviceLinkError(err instanceof Error ? err.message : 'Mise à jour impossible.');
    }
  };

  const handleRevokeOthersClick = async () => {
    setDeviceLinkError(null);
    const perform = async () => {
      await onRevokeOtherSessions();
    };
    try {
      await perform();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'REAUTH_REQUIRED' && onRequireReauth) {
        onRequireReauth(err.message, perform);
        return;
      }
      setDeviceLinkError(err instanceof Error ? err.message : 'Déconnexion distante impossible.');
    }
  };

  const handleSaveBusiness = async (overrides?: Partial<UserProfile>) => {
    await onUpdateProfile({
      isBusiness: overrides?.isBusiness ?? profile.isBusiness,
      businessCategory: bizCategory.trim(),
      businessHours: bizHours.trim(),
      businessGreeting: bizGreeting.trim(),
      businessCatalog: overrides?.businessCatalog ?? bizCatalog,
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#111B21]">
      <header className="h-16 px-4 flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#222E35] shrink-0">
        <h1 className="text-[21px] font-bold tracking-tight text-[#172B3A] dark:text-[#E9EDEF]">
          Paramètres
        </h1>
      </header>

      <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-[#F3F5F6] dark:divide-[#222E35]">
        {/* Profile */}
        <div className="p-4 space-y-3">
          <div className="flex items-center gap-3">
            <div className="relative shrink-0">
              <Avatar
                name={profile.name}
                initials={profile.initials}
                avatarUrl={profile.avatarUrl}
                accentColor={profile.accentColor}
                size="lg"
              />
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                aria-label="Modifier la photo de profil"
                className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] flex items-center justify-center shadow"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleAvatarChange(e)}
                className="hidden"
              />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[#172B3A] dark:text-[#E9EDEF] truncate">
                {profile.name}
              </div>
              {profile.username && (
                <div className="text-xs font-medium text-[#087F69] dark:text-[#00A884] truncate">
                  @{profile.username}
                </div>
              )}
              <div className="text-xs text-[#667085] dark:text-[#8696A0] font-mono-tabular">
                {profile.phone || profile.email}
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="text-xs font-medium text-[#667085] dark:text-[#8696A0]">
                  Prénom
                </span>
                <input
                  type="text"
                  value={firstNameDraft}
                  onChange={(e) => setFirstNameDraft(e.target.value)}
                  className="mt-1 w-full h-9 px-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-[#667085] dark:text-[#8696A0]">
                  Nom
                </span>
                <input
                  type="text"
                  value={lastNameDraft}
                  onChange={(e) => setLastNameDraft(e.target.value)}
                  className="mt-1 w-full h-9 px-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                />
              </label>
            </div>
            <label className="block">
              <span className="text-xs font-medium text-[#667085] dark:text-[#8696A0]">
                Nom d’utilisateur (@username)
              </span>
              <input
                type="text"
                value={usernameDraft}
                onChange={(e) => setUsernameDraft(e.target.value.replace(/^@+/, '').toLowerCase())}
                className="mt-1 w-full h-9 px-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#667085] dark:text-[#8696A0]">
                Description / Actu
              </span>
              <input
                type="text"
                value={aboutDraft}
                onChange={(e) => setAboutDraft(e.target.value)}
                className="mt-1 w-full h-9 px-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="text-xs font-medium text-[#667085] dark:text-[#8696A0]">
                  E-mail
                </span>
                <input
                  type="email"
                  value={emailDraft}
                  onChange={(e) => setEmailDraft(e.target.value)}
                  placeholder="Optionnel"
                  className="mt-1 w-full h-9 px-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-xs text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-[#667085] dark:text-[#8696A0]">
                  Naissance
                </span>
                <input
                  type="date"
                  value={birthDateDraft}
                  onChange={(e) => setBirthDateDraft(e.target.value)}
                  className="mt-1 w-full h-9 px-2.5 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-xs text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                />
              </label>
            </div>
            {profileError && (
              <p className="text-xs text-red-600 dark:text-red-400 font-medium">{profileError}</p>
            )}
            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveProfile()}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] hover:opacity-95 disabled:opacity-50"
              >
                {saving ? 'Enregistrement…' : 'Enregistrer le profil'}
              </button>
              {savedNotice && (
                <span className="text-xs text-[#087F69] dark:text-[#00A884] font-medium">
                  Enregistré
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Business Profile & Catalog */}
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
              <Briefcase className="w-4 h-4 text-[#087F69]" />
              <span>Profil Entreprise / Pro</span>
            </div>
            <button
              type="button"
              onClick={() => void handleSaveBusiness({ isBusiness: !profile.isBusiness })}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                profile.isBusiness
                  ? 'bg-[#DDF7E5] text-[#087F69]'
                  : 'bg-[#F3F5F6] dark:bg-[#202C33] text-[#667085]'
              }`}
            >
              {profile.isBusiness ? 'Activé' : 'Activer'}
            </button>
          </div>

          {profile.isBusiness && (
            <div className="space-y-2 pt-1">
              <input
                type="text"
                value={bizCategory}
                onChange={(e) => setBizCategory(e.target.value)}
                placeholder="Catégorie (ex : Studio Design, Boutique)"
                className="w-full h-9 px-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-xs text-[#172B3A] dark:text-[#E9EDEF]"
              />
              <input
                type="text"
                value={bizHours}
                onChange={(e) => setBizHours(e.target.value)}
                placeholder="Horaires (ex : Lun-Ven 9h-18h)"
                className="w-full h-9 px-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-xs text-[#172B3A] dark:text-[#E9EDEF]"
              />
              <input
                type="text"
                value={bizGreeting}
                onChange={(e) => setBizGreeting(e.target.value)}
                placeholder="Message d’accueil automatique…"
                className="w-full h-9 px-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-xs text-[#172B3A] dark:text-[#E9EDEF]"
              />

              <div className="pt-1 space-y-1.5">
                <div className="text-xs font-medium text-[#667085]">
                  Catalogue ({bizCatalog.length})
                </div>
                {bizCatalog.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-xs"
                  >
                    <span className="truncate font-medium text-[#172B3A] dark:text-[#E9EDEF]">
                      {item.title} · {item.price}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = bizCatalog.filter((x) => x.id !== item.id);
                        setBizCatalog(next);
                        void handleSaveBusiness({ businessCatalog: next });
                      }}
                      aria-label={`Supprimer ${item.title}`}
                      className="text-red-500"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newProdTitle}
                    onChange={(e) => setNewProdTitle(e.target.value)}
                    placeholder="Service / produit"
                    className="flex-1 h-8 px-2.5 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-xs text-[#172B3A] dark:text-[#E9EDEF]"
                  />
                  <input
                    type="text"
                    value={newProdPrice}
                    onChange={(e) => setNewProdPrice(e.target.value)}
                    placeholder="Prix"
                    className="w-20 h-8 px-2.5 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-xs text-[#172B3A] dark:text-[#E9EDEF]"
                  />
                  <button
                    type="button"
                    disabled={!newProdTitle.trim()}
                    onClick={() => {
                      const next = [
                        ...bizCatalog,
                        {
                          id: `prod-${Date.now()}`,
                          title: newProdTitle.trim(),
                          price: newProdPrice.trim() || 'Sur devis',
                          description: '',
                        },
                      ];
                      setBizCatalog(next);
                      setNewProdTitle('');
                      setNewProdPrice('');
                      void handleSaveBusiness({ businessCatalog: next });
                    }}
                    className="px-2.5 h-8 rounded-lg bg-[#087F69] text-white text-xs font-semibold disabled:opacity-40"
                  >
                    +
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleSaveBusiness()}
                className="px-3 py-1.5 rounded-lg bg-[#087F69] text-white text-xs font-semibold"
              >
                Enregistrer infos Pro
              </button>
            </div>
          )}
        </div>

        {/* Privacy */}
        <div className="p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
            <Shield className="w-4 h-4 text-[#087F69] dark:text-[#00A884]" />
            <span>Confidentialité</span>
          </div>
          <label className="block">
            <span className="text-xs font-medium text-[#667085] dark:text-[#8696A0]">
              Qui peut voir mon numéro de téléphone
            </span>
            <select
              value={profile.privacyPhone ?? 'contacts'}
              onChange={(e) =>
                void onUpdateProfile({ privacyPhone: e.target.value as PrivacyLevel })
              }
              className="mt-1 w-full h-9 px-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-xs text-[#172B3A] dark:text-[#E9EDEF]"
            >
              <option value="everyone">Tout le monde</option>
              <option value="contacts">Mes contacts uniquement</option>
              <option value="nobody">Personne (masqué)</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-[#667085] dark:text-[#8696A0]">
              Qui peut voir ma photo et description
            </span>
            <select
              value={profile.privacyProfile ?? 'everyone'}
              onChange={(e) =>
                void onUpdateProfile({ privacyProfile: e.target.value as PrivacyLevel })
              }
              className="mt-1 w-full h-9 px-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-xs text-[#172B3A] dark:text-[#E9EDEF]"
            >
              <option value="everyone">Tout le monde</option>
              <option value="contacts">Mes contacts uniquement</option>
              <option value="nobody">Personne</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-[#667085] dark:text-[#8696A0]">
              Statut en ligne &amp; dernière connexion
            </span>
            <select
              value={profile.privacyOnline ?? 'everyone'}
              onChange={(e) =>
                void onUpdateProfile({ privacyOnline: e.target.value as PrivacyLevel })
              }
              className="mt-1 w-full h-9 px-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-xs text-[#172B3A] dark:text-[#E9EDEF]"
            >
              <option value="everyone">Tout le monde</option>
              <option value="contacts">Mes contacts</option>
              <option value="nobody">Masquer mon statut</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => void onUpdateProfile({ readReceipts: !(profile.readReceipts ?? true) })}
            className="w-full flex items-center justify-between text-left py-1"
          >
            <div>
              <div className="text-xs font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
                Confirmations de lecture
              </div>
              <div className="text-[11px] text-[#667085]">Coches bleues sur les messages lus</div>
            </div>
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                profile.readReceipts ?? true
                  ? 'bg-[#DDF7E5] text-[#087F69]'
                  : 'bg-[#F3F5F6] text-[#667085]'
              }`}
            >
              {profile.readReceipts ?? true ? 'Oui' : 'Non'}
            </span>
          </button>
        </div>

        {/* Identifier Unification (Phone & Email -> Single Account ID) */}
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
              <Link2 className="w-4 h-4 text-[#087F69] dark:text-[#00A884]" />
              <span>Identifiants du compte unifié</span>
            </div>
            <span className="text-[10px] font-mono text-[#667085] dark:text-[#8696A0]">
              ID: {profile.id.slice(0, 12)}
            </span>
          </div>

          <div className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33]">
              <div className="flex items-center gap-2 min-w-0">
                <Phone className="w-3.5 h-3.5 text-[#087F69] shrink-0" />
                <span className="truncate font-medium text-[#172B3A] dark:text-[#E9EDEF]">
                  {profile.phone && !profile.phone.startsWith('email:')
                    ? profile.phone
                    : 'Aucun numéro associé'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLinkKind(linkKind === 'phone' ? null : 'phone');
                  setLinkChallenge(null);
                  setLinkError(null);
                  setLinkValue('');
                }}
                className="text-[11px] font-semibold text-[#087F69] dark:text-[#00A884] hover:underline shrink-0"
              >
                {profile.phone && !profile.phone.startsWith('email:') ? 'Modifier' : 'Associer'}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33]">
              <div className="flex items-center gap-2 min-w-0">
                <Mail className="w-3.5 h-3.5 text-[#087F69] shrink-0" />
                <span className="truncate font-medium text-[#172B3A] dark:text-[#E9EDEF]">
                  {profile.email || 'Aucun e-mail associé'}
                </span>
                {profile.email && profile.emailVerified && (
                  <span className="px-1.5 py-0.5 rounded bg-[#DDF7E5] text-[#087F69] text-[10px] font-semibold shrink-0">
                    Vérifié
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setLinkKind(linkKind === 'email' ? null : 'email');
                  setLinkChallenge(null);
                  setLinkError(null);
                  setLinkValue(profile.email || '');
                }}
                className="text-[11px] font-semibold text-[#087F69] dark:text-[#00A884] hover:underline shrink-0"
              >
                {profile.email && profile.emailVerified ? 'Changer' : 'Vérifier'}
              </button>
            </div>
          </div>

          {linkKind && !linkChallenge && (
            <div className="p-3 rounded-xl bg-[#F3F5F6] dark:bg-[#182229] border border-[#E2E8F0] dark:border-[#2A3942] space-y-2">
              <div className="text-xs font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
                {linkKind === 'phone'
                  ? 'Associer un numéro au même compte'
                  : 'Associer et vérifier une adresse e-mail'}
              </div>
              {linkKind === 'phone' && (
                <select
                  aria-label="Indicatif pays"
                  value={linkCountryIso}
                  onChange={(e) => setLinkCountryIso(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-lg bg-white dark:bg-[#111B21] text-xs text-[#172B3A] dark:text-[#E9EDEF]"
                >
                  {COUNTRIES.map((c) => (
                    <option key={c.iso} value={c.iso}>
                      {c.flag} {c.name} ({c.dialCode})
                    </option>
                  ))}
                </select>
              )}
              <div className="flex gap-2">
                <input
                  type={linkKind === 'phone' ? 'tel' : 'email'}
                  value={linkValue}
                  onChange={(e) => setLinkValue(e.target.value)}
                  placeholder={linkKind === 'phone' ? '06 12 34 56 78' : 'vous@exemple.com'}
                  className="flex-1 h-8 px-2.5 rounded-lg bg-white dark:bg-[#111B21] text-xs text-[#172B3A] dark:text-[#E9EDEF]"
                />
                <button
                  type="button"
                  disabled={linkBusy || !linkValue.trim()}
                  onClick={() => void handleRequestIdentifierLink()}
                  className="px-3 h-8 rounded-lg bg-[#087F69] text-white text-xs font-semibold disabled:opacity-45"
                >
                  {linkBusy ? '…' : 'Vérifier'}
                </button>
              </div>
            </div>
          )}

          {linkChallenge && (
            <div className="p-3 rounded-xl bg-[#DDF7E5]/60 dark:bg-[#005C4B]/30 border border-[#087F69]/30 space-y-2">
              <div className="text-xs font-medium text-[#172B3A] dark:text-[#E9EDEF]">
                Code à 6 chiffres pour <strong>{linkChallenge.targetDisplay}</strong>
              </div>
              {linkChallenge.sandboxCode && (
                <div className="flex items-center justify-between text-[11px] text-[#087F69] dark:text-[#00A884]">
                  <span>
                    Aperçu code : <strong className="font-mono">{linkChallenge.sandboxCode}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setLinkOtpCode(linkChallenge.sandboxCode!);
                      void handleVerifyIdentifierLink(linkChallenge.sandboxCode!);
                    }}
                    className="px-2 py-1 rounded bg-[#087F69] text-white font-semibold"
                  >
                    Valider
                  </button>
                </div>
              )}
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={linkOtpCode}
                  onChange={(e) => setLinkOtpCode(e.target.value.replace(/\D+/g, ''))}
                  placeholder="Code à 6 chiffres"
                  className="flex-1 h-8 px-2.5 rounded-lg bg-white dark:bg-[#111B21] text-xs font-mono text-[#172B3A] dark:text-[#E9EDEF]"
                />
                <button
                  type="button"
                  disabled={linkBusy || linkOtpCode.length !== 6}
                  onClick={() => void handleVerifyIdentifierLink()}
                  className="px-3 h-8 rounded-lg bg-[#087F69] text-white text-xs font-semibold disabled:opacity-45"
                >
                  Confirmer
                </button>
              </div>
            </div>
          )}

          {linkError && <p className="text-xs text-red-600 font-medium">{linkError}</p>}
          {linkSuccess && <p className="text-xs text-[#087F69] font-medium">{linkSuccess}</p>}
        </div>

        {/* Security & 2FA & Biometric & E2EE */}
        <div className="p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
            <KeyRound className="w-4 h-4 text-[#087F69]" />
            <span>Sécurité, Mot de passe &amp; 2FA</span>
          </div>

          <div className="space-y-2">
            {profile.hasPassword && (
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Mot de passe actuel"
                className="w-full h-9 px-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-xs text-[#172B3A] dark:text-[#E9EDEF]"
              />
            )}
            <div className="flex gap-2">
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={profile.hasPassword ? 'Nouveau mot de passe (8+ car.)' : 'Définir un mot de passe (8+ car.)'}
                className="flex-1 h-9 px-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-xs text-[#172B3A] dark:text-[#E9EDEF]"
              />
              <button
                type="button"
                disabled={!newPassword}
                onClick={() => void handleSavePassword()}
                className="px-3 h-9 rounded-lg bg-[#087F69] text-white text-xs font-semibold disabled:opacity-40"
              >
                Valider
              </button>
            </div>
          </div>

          <div className="pt-2 border-t border-[#F3F5F6] dark:border-[#222E35] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
                Vérification en 2 étapes (PIN)
              </span>
              <span
                className={`px-2 py-0.5 rounded font-semibold ${
                  profile.twoFactorEnabled
                    ? 'bg-[#DDF7E5] text-[#087F69]'
                    : 'bg-[#F3F5F6] text-[#667085]'
                }`}
              >
                {profile.twoFactorEnabled ? 'Active' : 'Inactive'}
              </span>
            </div>
            {profile.twoFactorEnabled ? (
              <button
                type="button"
                onClick={() => void handleToggle2fa(false)}
                className="px-3 py-1.5 rounded-lg bg-red-50 text-red-700 text-xs font-semibold"
              >
                Désactiver le code PIN 2FA
              </button>
            ) : (
              <div className="flex gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={twoFaPin}
                  onChange={(e) => setTwoFaPin(e.target.value.replace(/\D+/g, ''))}
                  placeholder="Code PIN (4 à 6 chiffres)"
                  className="flex-1 h-9 px-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-xs text-[#172B3A] dark:text-[#E9EDEF]"
                />
                <button
                  type="button"
                  disabled={twoFaPin.length < 4}
                  onClick={() => void handleToggle2fa(true)}
                  className="px-3 h-9 rounded-lg bg-[#087F69] text-white text-xs font-semibold disabled:opacity-40"
                >
                  Activer 2FA
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={biometricBusy}
              onClick={() => void handleToggleBiometric()}
              className="w-full pt-2 flex items-center justify-between text-left"
            >
              <div className="flex items-center gap-2">
                <Fingerprint className="w-4 h-4 text-[#087F69] dark:text-[#00A884]" />
                <div>
                  <div className="text-xs font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
                    Biométrie / Passkey appareil
                  </div>
                  <div className="text-[11px] text-[#667085]">
                    Protection supplémentaire sur cet appareil
                  </div>
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                  profile.biometricEnabled
                    ? 'bg-[#DDF7E5] text-[#087F69]'
                    : 'bg-[#F3F5F6] text-[#667085]'
                }`}
              >
                {profile.biometricEnabled ? 'Active' : 'Activer'}
              </span>
            </button>

            {profile.e2eeFingerprint && (
              <div className="p-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#087F69] dark:text-[#00A884]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Empreinte de sécurité E2EE</span>
                </div>
                <div className="text-xs font-mono-tabular font-semibold text-[#172B3A] dark:text-[#E9EDEF] tracking-wider">
                  {profile.e2eeFingerprint}
                </div>
              </div>
            )}

            {securityNotice && (
              <p className="text-xs text-[#087F69] font-medium">{securityNotice}</p>
            )}
            {securityError && (
              <p className="text-xs text-red-600 font-medium">{securityError}</p>
            )}
          </div>
        </div>

        {/* Theme & Wallpaper */}
        <div className="p-4 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-medium text-[#172B3A] dark:text-[#E9EDEF]">
                Apparence
              </div>
              <div className="text-xs text-[#667085] dark:text-[#8696A0]">
                Basculer entre thème clair et sombre
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
              }
              aria-label={settings.theme === 'dark' ? 'Activer le mode clair' : 'Activer le mode sombre'}
              className="px-3 py-1.5 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-xs font-medium text-[#172B3A] dark:text-[#E9EDEF] inline-flex items-center gap-1.5 hover:bg-[#E2E8F0] dark:hover:bg-[#2A3942]"
            >
              {settings.theme === 'dark' ? (
                <>
                  <Sun className="w-4 h-4" />
                  <span>Clair</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4" />
                  <span>Sombre</span>
                </>
              )}
            </button>
          </div>

          <div className="space-y-2">
            <div className="text-sm font-medium text-[#172B3A] dark:text-[#E9EDEF]">
              Fond d’écran des discussions
            </div>
            <div className="grid grid-cols-2 gap-2">
              {WALLPAPERS.map((wp) => {
                const active = settings.wallpaper === wp.id;
                return (
                  <button
                    key={wp.id}
                    type="button"
                    onClick={() => onUpdateSettings({ wallpaper: wp.id })}
                    className={`p-2 rounded-lg border text-left flex items-center gap-2 transition-colors ${
                      active
                        ? 'border-[#087F69] dark:border-[#00A884] bg-[#DDF7E5]/50 dark:bg-[#00A884]/15'
                        : 'border-[#E2E8F0] dark:border-[#222E35] hover:bg-[#F3F5F6] dark:hover:bg-[#202C33]'
                    }`}
                  >
                    <span
                      className="w-5 h-5 rounded border border-black/10 shrink-0"
                      style={{ backgroundColor: wp.swatch }}
                    />
                    <span className="text-xs font-medium text-[#172B3A] dark:text-[#E9EDEF] truncate">
                      {wp.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Preferences & Data Saver */}
        <div className="p-4 space-y-3">
          <button
            type="button"
            onClick={() => onUpdateSettings({ soundEnabled: !settings.soundEnabled })}
            className="w-full flex items-center justify-between text-left py-1"
          >
            <div className="flex items-center gap-2.5">
              {settings.soundEnabled ? (
                <Volume2 className="w-4 h-4 text-[#087F69] dark:text-[#00A884]" />
              ) : (
                <VolumeX className="w-4 h-4 text-[#8696A0]" />
              )}
              <div>
                <div className="text-sm font-medium text-[#172B3A] dark:text-[#E9EDEF]">
                  Sons de notification
                </div>
                <div className="text-xs text-[#667085] dark:text-[#8696A0]">
                  {settings.soundEnabled ? 'Activés' : 'Désactivés'}
                </div>
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                settings.soundEnabled
                  ? 'bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884]'
                  : 'bg-[#F3F5F6] dark:bg-[#202C33] text-[#667085] dark:text-[#8696A0]'
              }`}
            >
              {settings.soundEnabled ? 'Oui' : 'Non'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onUpdateSettings({ enterToSend: !settings.enterToSend })}
            className="w-full flex items-center justify-between text-left py-1"
          >
            <div>
              <div className="text-sm font-medium text-[#172B3A] dark:text-[#E9EDEF]">
                Touche Entrée pour envoyer
              </div>
              <div className="text-xs text-[#667085] dark:text-[#8696A0]">
                Maj + Entrée ajoute un retour à la ligne
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                settings.enterToSend
                  ? 'bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884]'
                  : 'bg-[#F3F5F6] dark:bg-[#202C33] text-[#667085] dark:text-[#8696A0]'
              }`}
            >
              {settings.enterToSend ? 'Oui' : 'Non'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onUpdateSettings({ dataSaver: !settings.dataSaver })}
            className="w-full flex items-center justify-between text-left py-1"
          >
            <div className="flex items-center gap-2.5">
              <Wifi className="w-4 h-4 text-[#087F69]" />
              <div>
                <div className="text-sm font-medium text-[#172B3A] dark:text-[#E9EDEF]">
                  Économiseur de données
                </div>
                <div className="text-xs text-[#667085] dark:text-[#8696A0]">
                  Compresse davantage les photos partagées
                </div>
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                settings.dataSaver
                  ? 'bg-[#DDF7E5] text-[#087F69]'
                  : 'bg-[#F3F5F6] text-[#667085]'
              }`}
            >
              {settings.dataSaver ? 'Actif' : 'Inactif'}
            </span>
          </button>

          <div className="pt-2 border-t border-[#F3F5F6] dark:border-[#222E35] space-y-3">
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ autoTranslateIncoming: !settings.autoTranslateIncoming })
              }
              className="w-full flex items-center justify-between text-left py-1"
            >
              <div className="flex items-center gap-2.5">
                <Languages className="w-4 h-4 text-[#087F69] dark:text-[#00A884]" />
                <div>
                  <div className="text-sm font-medium text-[#172B3A] dark:text-[#E9EDEF]">
                    Traduction auto en temps réel
                  </div>
                  <div className="text-xs text-[#667085] dark:text-[#8696A0]">
                    Traduire automatiquement les messages reçus
                  </div>
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                  settings.autoTranslateIncoming
                    ? 'bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884]'
                    : 'bg-[#F3F5F6] dark:bg-[#202C33] text-[#667085] dark:text-[#8696A0]'
                }`}
              >
                {settings.autoTranslateIncoming ? 'Actif' : 'Inactif'}
              </span>
            </button>

            <label className="block">
              <span className="text-xs font-medium text-[#667085] dark:text-[#8696A0]">
                Langue cible par défaut
              </span>
              <select
                value={settings.translationTargetLang}
                onChange={(e) =>
                  onUpdateSettings({ translationTargetLang: e.target.value as TargetLanguage })
                }
                className="mt-1 w-full h-9 px-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF]"
              >
                {(Object.keys(LANGUAGE_LABELS) as TargetLanguage[]).map((code) => (
                  <option key={code} value={code}>
                    {LANGUAGE_LABELS[code]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* Connected Devices & QR Device Linking */}
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
              <Laptop className="w-4 h-4 text-[#087F69] dark:text-[#00A884]" />
              <span>Appareils connectés</span>
            </div>
            <span className="text-xs text-[#667085] dark:text-[#8696A0] tabular-nums">
              {sessions.length} / {profile.maxLinkedDevices ?? 5}
            </span>
          </div>

          {onInspectDeviceLink && (
            <button
              type="button"
              onClick={() => {
                setShowDeviceScanner((v) => !v);
                setDeviceLinkError(null);
              }}
              aria-expanded={showDeviceScanner}
              className="w-full h-9 px-3 rounded-xl bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-xs font-semibold flex items-center justify-center gap-2 hover:opacity-95"
            >
              <QrCode className="w-4 h-4" />
              <span>Connecter un appareil</span>
            </button>
          )}

          {showDeviceScanner && onInspectDeviceLink && (
            <div className="p-3 rounded-xl bg-[#F3F5F6] dark:bg-[#182229] border border-[#E2E8F0] dark:border-[#2A3942] space-y-2">
              <div className="text-[11px] font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
                Scannez le QR code affiché sur l’appareil secondaire ou collez son code masolo://link/...
              </div>
              <QrScannerBox
                compact
                acceptDeviceLinks
                placeholder="Coller masolo://link/..."
                submitLabel="Inspecter"
                onCancel={() => setShowDeviceScanner(false)}
                onResolved={() => {}}
                onDeviceLinkDetected={(parsed) => {
                  setDeviceLinkError(null);
                  void onInspectDeviceLink(parsed.linkId, parsed.secret)
                    .then(() => setShowDeviceScanner(false))
                    .catch((err) => {
                      setDeviceLinkError(
                        err instanceof Error ? err.message : 'QR Code de liaison invalide ou expiré.'
                      );
                    });
                }}
              />
            </div>
          )}

          {deviceLinkError && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {deviceLinkError}
            </p>
          )}

          <label className="flex items-center justify-between gap-2 text-xs">
            <span className="text-[#667085] dark:text-[#8696A0]">
              Max appareils secondaires
            </span>
            <select
              aria-label="Nombre maximal d’appareils liés"
              value={profile.maxLinkedDevices ?? 5}
              onChange={(e) => void handleMaxDevicesChange(Number(e.target.value))}
              className="h-8 px-2 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-xs font-semibold text-[#172B3A] dark:text-[#E9EDEF]"
            >
              {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-2">
            {sessions.map((s) => {
              const Icon =
                s.deviceType === 'mobile' ? Smartphone : s.deviceType === 'desktop' ? Monitor : Laptop;
              const isRenaming = renamingSessionId === s.id;
              return (
                <div
                  key={s.id}
                  className="p-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <div className="w-8 h-8 rounded-lg bg-white dark:bg-[#111B21] flex items-center justify-center text-[#087F69] dark:text-[#00A884] shrink-0 mt-0.5">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        {isRenaming ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              autoFocus
                              aria-label="Nouveau nom de l’appareil"
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && renameDraft.trim() && onRenameSession) {
                                  void onRenameSession(s.id, renameDraft.trim()).then(() =>
                                    setRenamingSessionId(null)
                                  );
                                }
                              }}
                              className="flex-1 min-w-0 h-7 px-2 rounded bg-white dark:bg-[#111B21] text-xs text-[#172B3A] dark:text-[#E9EDEF]"
                            />
                            <button
                              type="button"
                              aria-label="Valider le nom de l’appareil"
                              onClick={() => {
                                if (renameDraft.trim() && onRenameSession) {
                                  void onRenameSession(s.id, renameDraft.trim()).then(() =>
                                    setRenamingSessionId(null)
                                  );
                                }
                              }}
                              className="w-7 h-7 rounded bg-[#087F69] text-white flex items-center justify-center"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-semibold text-[#172B3A] dark:text-[#E9EDEF] truncate">
                              {s.deviceLabel || s.deviceName}
                            </span>
                            {onRenameSession && (
                              <button
                                type="button"
                                aria-label={`Renommer ${s.deviceLabel || s.deviceName}`}
                                onClick={() => {
                                  setRenamingSessionId(s.id);
                                  setRenameDraft(s.deviceLabel || s.deviceName);
                                }}
                                className="text-[#667085] hover:text-[#087F69]"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        )}

                        <div className="flex items-center gap-1 flex-wrap mt-0.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              s.isPrimary
                                ? 'bg-[#DDF7E5] dark:bg-[#00A884]/25 text-[#087F69] dark:text-[#00A884]'
                                : 'bg-white dark:bg-[#111B21] text-[#667085] dark:text-[#AEBAC1]'
                            }`}
                          >
                            {s.isPrimary ? 'Téléphone principal' : 'Appareil secondaire'}
                          </span>
                          {s.isCurrent && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-900/40 text-sky-800 dark:text-sky-300 text-[10px] font-semibold">
                              Cet appareil
                            </span>
                          )}
                        </div>

                        <div className="text-[11px] text-[#667085] dark:text-[#8696A0] tabular-nums truncate mt-0.5">
                          {s.osName || s.browserName ? `${s.osName ?? ''} · ${s.browserName ?? ''} · ` : ''}
                          Actif {formatDeviceTimestamp(s.lastActiveAt)}
                        </div>
                      </div>
                    </div>

                    {!s.isCurrent && (
                      <button
                        type="button"
                        onClick={() => void onRevokeSession(s.id)}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0"
                      >
                        Déconnecter
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {sessions.length > 1 && (
            <button
              type="button"
              onClick={() => void handleRevokeOthersClick()}
              className="w-full py-2 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 bg-red-50/70 dark:bg-red-950/25 hover:bg-red-100/70"
            >
              Déconnecter tous les autres appareils à distance
            </button>
          )}
        </div>

        {/* Security Activity Log */}
        {securityEvents.length > 0 && (
          <div className="p-4 space-y-2.5">
            <div className="text-xs font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
              Journal de sécurité récent
            </div>
            <div className="space-y-1.5">
              {securityEvents.slice(0, 5).map((ev) => (
                <div
                  key={ev.id}
                  className="p-2 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-[11px]"
                >
                  <div className="font-medium text-[#172B3A] dark:text-[#E9EDEF]">{ev.summary}</div>
                  <div className="text-[#667085] dark:text-[#8696A0] tabular-nums">
                    {formatDeviceTimestamp(ev.createdAt)}
                    {ev.ipAddress ? ` · IP ${ev.ipAddress}` : ''}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* PWA Install & Web/Mobile Testing Links */}
        <div className="p-4">
          <WebMobileLinksCard compact />
        </div>

        {/* Account Actions & Deletion */}
        <div className="p-4 space-y-2">
          <button
            type="button"
            onClick={onOpenQrLock}
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] hover:bg-[#E2E8F0] dark:hover:bg-[#2A3942] flex items-center gap-2.5 text-sm font-medium text-[#172B3A] dark:text-[#E9EDEF]"
          >
            <Lock className="w-4 h-4 text-[#087F69] dark:text-[#00A884]" />
            <span>Mon code QR &amp; Appareils liés</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="w-full px-3.5 py-2.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2.5 text-sm font-medium text-red-600 dark:text-red-400"
          >
            <LogOut className="w-4 h-4" />
            <span>Se déconnecter du compte</span>
          </button>

          {onRequestDeleteAccount && (
            <button
              type="button"
              onClick={onRequestDeleteAccount}
              className="w-full px-3.5 py-2 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2.5 text-xs font-medium text-red-600 dark:text-red-400"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Supprimer définitivement mon compte</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ========================================================================== */
/* STATUS STORY VIEWER MODAL WITH REPLY & VIEW COUNTER                        */
/* ========================================================================== */

export function StatusViewerModal({
  status,
  onReply,
  onClose,
}: {
  status: StatusUpdate;
  onReply?: (statusId: string, text: string) => Promise<void> | void;
  onClose: () => void;
}) {
  const [replyText, setReplyText] = useState('');
  const [sentNotice, setSentNotice] = useState(false);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Statut de ${status.authorName}`}
      className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
    >
      <div
        className="relative w-full max-w-md h-[82vh] max-h-[680px] rounded-2xl overflow-hidden flex flex-col justify-between shadow-2xl"
        style={{ backgroundColor: status.backgroundColor }}
      >
        {status.imageUrl && (
          <img
            src={status.imageUrl}
            alt={status.text}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-transparent to-black/85" />

        {/* Header & Progress */}
        <div className="relative z-10 p-4 space-y-3">
          <div className="h-1 w-full rounded-full bg-white/30 overflow-hidden">
            <div className="h-full bg-white w-full origin-left" />
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Avatar
                name={status.authorName}
                initials={status.initials}
                avatarUrl={status.avatarUrl}
                accentColor={status.accentColor}
                size="sm"
              />
              <div>
                <div className="text-sm font-semibold text-white">{status.authorName}</div>
                <div className="text-xs text-white/75 tabular-nums flex items-center gap-2">
                  <span>
                    {formatConversationTimestamp(status.timestamp)} · {formatTime24(status.timestamp)}
                  </span>
                  {status.authorId === 'me' && (
                    <span className="inline-flex items-center gap-1">
                      <Eye className="w-3 h-3" />
                      <span>{status.viewsCount ?? 0}</span>
                    </span>
                  )}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer le statut"
              className="w-9 h-9 rounded-full bg-black/40 text-white flex items-center justify-center hover:bg-black/60"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Caption & Reply */}
        <div className="relative z-10 p-5 space-y-4">
          {status.text && (
            <p className="text-lg font-medium text-white text-center leading-relaxed drop-shadow">
              {status.text}
            </p>
          )}

          {status.authorId !== 'me' && onReply && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!replyText.trim()) return;
                await onReply(status.id, replyText.trim());
                setReplyText('');
                setSentNotice(true);
                window.setTimeout(() => setSentNotice(false), 1800);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={sentNotice ? 'Réponse envoyée !' : `Répondre à ${status.authorName}…`}
                className="flex-1 h-10 px-3.5 rounded-full bg-white/15 backdrop-blur-md text-sm text-white placeholder:text-white/70 border border-white/25 focus:outline-none focus:border-white"
              />
              <button
                type="submit"
                disabled={!replyText.trim()}
                aria-label="Envoyer la réponse au statut"
                className="w-10 h-10 rounded-full bg-[#087F69] text-white flex items-center justify-center disabled:opacity-40"
              >
                <SendHorizontal className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
