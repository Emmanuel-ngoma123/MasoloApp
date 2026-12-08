import { useEffect, useState } from 'react';
import {
  Archive,
  Ban,
  Bell,
  BellOff,
  Briefcase,
  Clock,
  Crown,
  Edit3,
  FileText,
  Flag,
  LogOut,
  Pin,
  Search,
  Star,
  Trash2,
  UserMinus,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import {
  formatConversationTimestamp,
  formatTime24,
  getSharedMedia,
  searchMessagesInConversation,
  type Conversation,
  type Participant,
} from '../utils/chatLogic';
import { Avatar } from './Avatar';

interface RightDrawerProps {
  mode: 'info' | 'search';
  conversation: Conversation;
  contacts: Participant[];
  onClose: () => void;
  onJumpToMessage: (messageId: string) => void;
  onToggleMute: (conversationId: string) => void;
  onToggleFavorite: (conversationId: string) => void;
  onToggleArchive: (conversationId: string) => void;
  onClearMessages: (conversationId: string) => void;
  onOpenLightbox: (url: string, caption?: string, kind?: 'image' | 'video') => void;
  onToggleBlock?: (userId: string, blocked: boolean) => void;
  onReportUser?: (userId: string, reason: string, blockToo: boolean) => void;
  onUpdateEphemeral?: (conversationId: string, seconds: number) => void;
  onUnpinMessage?: (conversationId: string) => void;
  onUpdateGroup?: (
    conversationId: string,
    payload: {
      name?: string;
      about?: string;
      addMemberId?: string;
      removeMemberId?: string;
      promoteMemberId?: string;
      leaveGroup?: boolean;
    }
  ) => Promise<void> | void;
}

export function RightDrawer({
  mode,
  conversation,
  contacts,
  onClose,
  onJumpToMessage,
  onToggleMute,
  onToggleFavorite,
  onToggleArchive,
  onClearMessages,
  onOpenLightbox,
  onToggleBlock,
  onReportUser,
  onUpdateEphemeral,
  onUnpinMessage,
  onUpdateGroup,
}: RightDrawerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [reportNotice, setReportNotice] = useState(false);
  const [editingGroup, setEditingGroup] = useState(false);
  const [groupNameDraft, setGroupNameDraft] = useState(conversation.name);
  const [groupAboutDraft, setGroupAboutDraft] = useState(conversation.about);
  const [addingMember, setAddingMember] = useState(false);

  useEffect(() => {
    setGroupNameDraft(conversation.name);
    setGroupAboutDraft(conversation.about);
    setEditingGroup(false);
    setAddingMember(false);
    setReportNotice(false);
  }, [conversation.id, conversation.name, conversation.about]);

  if (mode === 'search') {
    const matches = searchMessagesInConversation(conversation.messages, searchQuery);

    return (
      <aside
        aria-label="Rechercher dans la discussion"
        className="absolute inset-0 z-30 lg:static lg:z-auto lg:w-[340px] shrink-0 h-full bg-white dark:bg-[#111B21] border-l border-[#E2E8F0] dark:border-[#222E35] flex flex-col"
      >
        <header className="h-16 px-4 flex items-center gap-3 bg-[#F3F5F6] dark:bg-[#202C33] border-b border-[#E2E8F0] dark:border-[#222E35] shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la recherche"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#E2E8F0] dark:hover:bg-[#2A3942]"
          >
            <X className="w-5 h-5" />
          </button>
          <h2 className="text-base font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
            Rechercher des messages
          </h2>
        </header>

        <div className="p-3 border-b border-[#E2E8F0] dark:border-[#222E35]">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-[#667085] dark:text-[#8696A0] absolute left-3 pointer-events-none" />
            <input
              type="search"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher un mot-clé..."
              aria-label="Mot-clé à rechercher dans cette discussion"
              className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] placeholder:text-[#667085] dark:placeholder:text-[#8696A0] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-[#F3F5F6] dark:divide-[#222E35]">
          {!searchQuery.trim() ? (
            <p className="px-6 py-12 text-center text-xs text-[#667085] dark:text-[#8696A0]">
              Saisissez un mot pour rechercher dans la conversation avec {conversation.name}.
            </p>
          ) : matches.length === 0 ? (
            <p className="px-6 py-12 text-center text-xs text-[#667085] dark:text-[#8696A0]">
              Aucun message ne correspond à « {searchQuery} ».
            </p>
          ) : (
            matches.map((msg) => (
              <button
                key={msg.id}
                type="button"
                onClick={() => onJumpToMessage(msg.id)}
                className="w-full px-4 py-3 text-left hover:bg-[#F3F5F6] dark:hover:bg-[#202C33] transition-colors"
              >
                <div className="flex items-center justify-between text-xs text-[#667085] dark:text-[#8696A0]">
                  <span className="font-medium text-[#087F69] dark:text-[#00A884]">
                    {msg.senderId === 'me' ? 'Vous' : msg.senderName}
                  </span>
                  <span className="tabular-nums">
                    {formatConversationTimestamp(msg.timestamp)} · {formatTime24(msg.timestamp)}
                  </span>
                </div>
                <p className="mt-1 text-sm text-[#172B3A] dark:text-[#E9EDEF] line-clamp-2">
                  {msg.text || msg.attachment?.caption || msg.attachment?.fileName || msg.poll?.question}
                </p>
              </button>
            ))
          )}
        </div>
      </aside>
    );
  }

  const sharedMedia = getSharedMedia(conversation);
  const starredInChat = conversation.messages.filter((m) => m.starred && !m.deleted);
  const pinnedMsg = conversation.pinnedMessageId
    ? conversation.messages.find((m) => m.id === conversation.pinnedMessageId && !m.deleted)
    : undefined;
  const directPeer = !conversation.isGroup ? conversation.participants[0] : undefined;
  const memberIds = new Set(conversation.participants.map((p) => p.id));
  const addableContacts = contacts.filter((c) => !memberIds.has(c.id) && !c.blocked);

  return (
    <aside
      aria-label="Informations de la discussion"
      className="absolute inset-0 z-30 lg:static lg:z-auto lg:w-[340px] shrink-0 h-full bg-[#F3F5F6] dark:bg-[#111B21] border-l border-[#E2E8F0] dark:border-[#222E35] flex flex-col"
    >
      <header className="h-16 px-4 flex items-center gap-3 bg-[#F3F5F6] dark:bg-[#202C33] border-b border-[#E2E8F0] dark:border-[#222E35] shrink-0">
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer les informations"
          className="w-9 h-9 rounded-full flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#E2E8F0] dark:hover:bg-[#2A3942]"
        >
          <X className="w-5 h-5" />
        </button>
        <h2 className="text-base font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
          {conversation.isGroup ? 'Infos du groupe' : 'Infos du contact'}
        </h2>
      </header>

      <div className="flex-1 overflow-y-auto custom-scrollbar space-y-2.5 pb-6">
        {/* Identity block */}
        <div className="bg-white dark:bg-[#182229] px-6 py-6 flex flex-col items-center text-center">
          <Avatar
            name={conversation.name}
            initials={conversation.initials}
            avatarUrl={conversation.avatarUrl}
            accentColor={conversation.accentColor}
            isGroup={conversation.isGroup}
            size="xl"
          />
          <h3 className="mt-3 text-lg font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
            {conversation.name}
          </h3>
          {conversation.username && (
            <div className="text-xs font-medium text-[#087F69] dark:text-[#00A884]">
              @{conversation.username}
            </div>
          )}
          {conversation.phone ? (
            <p className="mt-0.5 text-sm text-[#667085] dark:text-[#8696A0] font-mono-tabular">
              {conversation.phone}
            </p>
          ) : (
            <p className="mt-0.5 text-xs text-[#667085] dark:text-[#8696A0] tabular-nums">
              {conversation.isGroup
                ? `Groupe · ${conversation.participants.length + 1} participants`
                : 'Discussion MasoloApp'}
            </p>
          )}
        </div>

        {/* About & Group Edit */}
        <div className="bg-white dark:bg-[#182229] px-5 py-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <div className="text-xs font-medium text-[#667085] dark:text-[#8696A0]">
              {conversation.isGroup ? 'Description du groupe' : 'Actu'}
            </div>
            {conversation.isGroup && onUpdateGroup && (
              <button
                type="button"
                onClick={() => setEditingGroup((v) => !v)}
                aria-label="Modifier le groupe"
                className="text-xs font-semibold text-[#087F69] dark:text-[#00A884] inline-flex items-center gap-1"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{editingGroup ? 'Fermer' : 'Modifier'}</span>
              </button>
            )}
          </div>
          {editingGroup && onUpdateGroup ? (
            <div className="space-y-2 pt-1">
              <input
                type="text"
                value={groupNameDraft}
                onChange={(e) => setGroupNameDraft(e.target.value)}
                placeholder="Nom du groupe"
                className="w-full h-9 px-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-xs text-[#172B3A] dark:text-[#E9EDEF]"
              />
              <textarea
                rows={2}
                value={groupAboutDraft}
                onChange={(e) => setGroupAboutDraft(e.target.value)}
                placeholder="Description..."
                className="w-full p-2.5 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-xs text-[#172B3A] dark:text-[#E9EDEF]"
              />
              <button
                type="button"
                onClick={() => {
                  void onUpdateGroup(conversation.id, {
                    name: groupNameDraft.trim(),
                    about: groupAboutDraft.trim(),
                  });
                  setEditingGroup(false);
                }}
                className="px-3 py-1.5 rounded-lg bg-[#087F69] text-white text-xs font-semibold"
              >
                Enregistrer
              </button>
            </div>
          ) : (
            <p className="text-sm text-[#172B3A] dark:text-[#E9EDEF] leading-relaxed">
              {conversation.about}
            </p>
          )}
        </div>

        {/* Business Profile & Catalog (if direct peer is Business) */}
        {directPeer?.isBusiness && (
          <div className="bg-white dark:bg-[#182229] px-5 py-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#087F69] dark:text-[#00A884]">
              <Briefcase className="w-4 h-4" />
              <span>Profil Entreprise · {directPeer.businessCategory || 'Professionnel'}</span>
            </div>
            {directPeer.businessHours && (
              <div className="text-xs text-[#667085] dark:text-[#8696A0]">
                Horaires : {directPeer.businessHours}
              </div>
            )}
            {directPeer.businessGreeting && (
              <div className="p-2.5 rounded-lg bg-[#DDF7E5]/50 dark:bg-[#00A884]/15 text-xs text-[#172B3A] dark:text-[#E9EDEF]">
                {directPeer.businessGreeting}
              </div>
            )}
            {directPeer.businessCatalog && directPeer.businessCatalog.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
                  Catalogue ({directPeer.businessCatalog.length})
                </div>
                {directPeer.businessCatalog.map((item) => (
                  <div
                    key={item.id}
                    className="p-2.5 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
                        {item.title}
                      </div>
                      {item.description && (
                        <div className="text-[11px] text-[#667085] dark:text-[#8696A0]">
                          {item.description}
                        </div>
                      )}
                    </div>
                    <span className="text-xs font-bold text-[#087F69] dark:text-[#00A884] shrink-0">
                      {item.price}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Ephemeral timer & Pinned message */}
        <div className="bg-white dark:bg-[#182229] px-5 py-3.5 space-y-3">
          {onUpdateEphemeral && (
            <label className="block space-y-1">
              <span className="flex items-center gap-1.5 text-xs font-medium text-[#667085] dark:text-[#8696A0]">
                <Clock className="w-3.5 h-3.5 text-[#087F69]" />
                <span>Messages éphémères</span>
              </span>
              <select
                value={conversation.ephemeralSeconds ?? 0}
                onChange={(e) => onUpdateEphemeral(conversation.id, Number(e.target.value))}
                className="w-full h-9 px-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-xs font-medium text-[#172B3A] dark:text-[#E9EDEF]"
              >
                <option value={0}>Désactivés</option>
                <option value={86400}>24 heures</option>
                <option value={604800}>7 jours</option>
                <option value={2592000}>30 jours</option>
              </select>
            </label>
          )}

          {pinnedMsg && (
            <div className="p-2.5 rounded-xl bg-[#DDF7E5]/60 dark:bg-[#00A884]/15 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#087F69] dark:text-[#00A884]">
                <span className="inline-flex items-center gap-1">
                  <Pin className="w-3 h-3" />
                  <span>Message épinglé</span>
                </span>
                {onUnpinMessage && (
                  <button
                    type="button"
                    onClick={() => onUnpinMessage(conversation.id)}
                    className="underline"
                  >
                    Désépingler
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => onJumpToMessage(pinnedMsg.id)}
                className="text-left text-xs text-[#172B3A] dark:text-[#E9EDEF] line-clamp-2 w-full"
              >
                {pinnedMsg.text || pinnedMsg.attachment?.caption || 'Message épinglé'}
              </button>
            </div>
          )}
        </div>

        {/* Group participants & admin actions */}
        {conversation.isGroup && (
          <div className="bg-white dark:bg-[#182229] px-5 py-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#667085] dark:text-[#8696A0] tabular-nums">
                {conversation.participants.length + 1} participants
              </span>
              {onUpdateGroup && addableContacts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setAddingMember((v) => !v)}
                  className="text-xs font-semibold text-[#087F69] dark:text-[#00A884] inline-flex items-center gap-1"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Ajouter</span>
                </button>
              )}
            </div>

            {addingMember && onUpdateGroup && (
              <div className="p-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] space-y-1.5 max-h-40 overflow-y-auto">
                {addableContacts.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      void onUpdateGroup(conversation.id, { addMemberId: c.id });
                      setAddingMember(false);
                    }}
                    className="w-full px-2 py-1.5 rounded-lg hover:bg-white dark:hover:bg-[#111B21] flex items-center justify-between text-xs text-[#172B3A] dark:text-[#E9EDEF]"
                  >
                    <span className="truncate">{c.name}</span>
                    <span className="text-[#087F69] font-semibold">Ajouter</span>
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-2.5">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-[#087F69] text-white text-xs font-semibold flex items-center justify-center">
                  Vous
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#172B3A] dark:text-[#E9EDEF]">Vous</div>
                  <div className="text-xs text-[#667085] dark:text-[#8696A0]">Participant</div>
                </div>
              </div>
              {conversation.participants.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      name={p.name}
                      initials={p.initials}
                      avatarUrl={p.avatarUrl}
                      accentColor={p.accentColor}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#172B3A] dark:text-[#E9EDEF] truncate">
                        {p.name}
                      </div>
                      <div className="text-xs text-[#667085] dark:text-[#8696A0] truncate">
                        {p.role === 'admin' ? 'Admin du groupe' : p.about}
                      </div>
                    </div>
                  </div>
                  {onUpdateGroup && (
                    <div className="flex items-center gap-1 shrink-0">
                      {p.role !== 'admin' && (
                        <button
                          type="button"
                          onClick={() =>
                            void onUpdateGroup(conversation.id, { promoteMemberId: p.id })
                          }
                          title="Nommer admin"
                          aria-label={`Nommer ${p.name} admin`}
                          className="w-7 h-7 rounded flex items-center justify-center text-[#087F69] hover:bg-[#DDF7E5]"
                        >
                          <Crown className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateGroup(conversation.id, { removeMemberId: p.id })
                        }
                        title="Retirer du groupe"
                        aria-label={`Retirer ${p.name}`}
                        className="w-7 h-7 rounded flex items-center justify-center text-red-500 hover:bg-red-50"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Shared media & documents */}
        <div className="bg-white dark:bg-[#182229] px-5 py-3.5 space-y-3">
          <div className="flex items-center justify-between text-xs font-medium text-[#667085] dark:text-[#8696A0]">
            <span>Médias et documents</span>
            <span className="tabular-nums">{sharedMedia.length}</span>
          </div>
          {sharedMedia.length === 0 ? (
            <p className="text-xs text-[#667085] dark:text-[#8696A0]">
              Aucun média partagé pour le moment.
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {sharedMedia.map((item) =>
                item.kind === 'image' && item.url ? (
                  <button
                    key={item.messageId}
                    type="button"
                    onClick={() => onOpenLightbox(item.url!, item.caption, 'image')}
                    className="aspect-square rounded-lg overflow-hidden bg-[#F3F5F6] dark:bg-[#202C33] hover:opacity-90 transition-opacity"
                  >
                    <img
                      src={item.url}
                      alt={item.caption ?? 'Média partagé'}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ) : item.kind === 'video' && item.url ? (
                  <button
                    key={item.messageId}
                    type="button"
                    onClick={() => onOpenLightbox(item.url!, item.caption, 'video')}
                    className="aspect-square rounded-lg bg-[#172B3A] text-white flex flex-col items-center justify-center gap-1"
                  >
                    <Video className="w-5 h-5" />
                    <span className="text-[10px]">Vidéo</span>
                  </button>
                ) : (
                  <button
                    key={item.messageId}
                    type="button"
                    onClick={() => onJumpToMessage(item.messageId)}
                    title={item.fileName}
                    className="aspect-square rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] p-2 flex flex-col items-center justify-center gap-1 text-[#667085] dark:text-[#AEBAC1] hover:bg-[#E2E8F0] dark:hover:bg-[#2A3942]"
                  >
                    <FileText className="w-5 h-5 text-[#087F69] dark:text-[#00A884]" />
                    <span className="text-[10px] truncate w-full text-center">
                      {item.fileName}
                    </span>
                  </button>
                )
              )}
            </div>
          )}
        </div>

        {/* Starred messages in this conversation */}
        {starredInChat.length > 0 && (
          <div className="bg-white dark:bg-[#182229] px-5 py-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs font-medium text-[#667085] dark:text-[#8696A0]">
              <span>Messages importants</span>
              <span className="tabular-nums">{starredInChat.length}</span>
            </div>
            <div className="space-y-1.5">
              {starredInChat.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onJumpToMessage(m.id)}
                  className="w-full p-2 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-left text-xs text-[#172B3A] dark:text-[#E9EDEF] hover:bg-[#E2E8F0] dark:hover:bg-[#2A3942] truncate"
                >
                  {m.text || m.attachment?.caption || m.attachment?.fileName}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Controls */}
        <div className="bg-white dark:bg-[#182229] divide-y divide-[#F3F5F6] dark:divide-[#222E35]">
          <button
            type="button"
            onClick={() => onToggleMute(conversation.id)}
            className="w-full px-5 py-3 flex items-center justify-between text-sm text-[#172B3A] dark:text-[#E9EDEF] hover:bg-[#F3F5F6] dark:hover:bg-[#202C33]"
          >
            <span className="flex items-center gap-3">
              {conversation.muted ? <BellOff className="w-4 h-4 text-[#667085]" /> : <Bell className="w-4 h-4 text-[#667085]" />}
              <span>{conversation.muted ? 'Réactiver les notifications' : 'Couper les notifications'}</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => onToggleFavorite(conversation.id)}
            className="w-full px-5 py-3 flex items-center justify-between text-sm text-[#172B3A] dark:text-[#E9EDEF] hover:bg-[#F3F5F6] dark:hover:bg-[#202C33]"
          >
            <span className="flex items-center gap-3">
              <Star className={`w-4 h-4 ${conversation.favorite ? 'fill-amber-400 text-amber-500' : 'text-[#667085]'}`} />
              <span>{conversation.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => onToggleArchive(conversation.id)}
            className="w-full px-5 py-3 flex items-center gap-3 text-sm text-[#172B3A] dark:text-[#E9EDEF] hover:bg-[#F3F5F6] dark:hover:bg-[#202C33]"
          >
            <Archive className="w-4 h-4 text-[#667085]" />
            <span>{conversation.archived ? 'Désarchiver la discussion' : 'Archiver la discussion'}</span>
          </button>

          <button
            type="button"
            onClick={() => onClearMessages(conversation.id)}
            className="w-full px-5 py-3 flex items-center gap-3 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
          >
            <Trash2 className="w-4 h-4" />
            <span>Effacer les messages</span>
          </button>

          {conversation.isGroup && onUpdateGroup && (
            <button
              type="button"
              onClick={() => void onUpdateGroup(conversation.id, { leaveGroup: true })}
              className="w-full px-5 py-3 flex items-center gap-3 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
            >
              <LogOut className="w-4 h-4" />
              <span>Quitter le groupe</span>
            </button>
          )}

          {!conversation.isGroup && conversation.otherUserId && onToggleBlock && (
            <button
              type="button"
              onClick={() => onToggleBlock(conversation.otherUserId!, !conversation.blocked)}
              className="w-full px-5 py-3 flex items-center gap-3 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
            >
              <Ban className="w-4 h-4" />
              <span>
                {conversation.blocked
                  ? `Débloquer ${conversation.name}`
                  : `Bloquer ${conversation.name}`}
              </span>
            </button>
          )}

          {!conversation.isGroup && conversation.otherUserId && onReportUser && (
            <button
              type="button"
              onClick={() => {
                onReportUser(
                  conversation.otherUserId!,
                  'Signalement depuis les infos du contact',
                  true
                );
                setReportNotice(true);
              }}
              className="w-full px-5 py-3 flex items-center gap-3 text-sm text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30"
            >
              <Flag className="w-4 h-4" />
              <span>
                {reportNotice
                  ? 'Contact signalé et bloqué'
                  : `Signaler ${conversation.name}`}
              </span>
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
