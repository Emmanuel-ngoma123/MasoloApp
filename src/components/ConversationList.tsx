import { useState, useRef, useEffect } from 'react';
import {
  Archive,
  ArchiveRestore,
  BarChart2,
  BellOff,
  Check,
  CheckCheck,
  ChevronDown,
  Clock,
  FileText,
  Image as ImageIcon,
  MessageSquarePlus,
  Mic,
  Pin,
  PinOff,
  QrCode,
  Search,
  Smile,
  Star,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  formatConversationTimestamp,
  getLastMessage,
  getMessagePreviewText,
  type ChatFilter,
  type Conversation,
} from '../utils/chatLogic';
import { Avatar } from './Avatar';
import { BrandLogo } from './BrandLogo';

interface ConversationListProps {
  conversations: Conversation[];
  activeConversationId: string | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  filter: ChatFilter;
  onFilterChange: (f: ChatFilter) => void;
  showArchived: boolean;
  onSelectConversation: (id: string) => void;
  onOpenNewChat: (initialTab?: 'direct' | 'group') => void;
  onTogglePin: (id: string) => void;
  onToggleArchive: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onToggleUnread: (id: string) => void;
  onDeleteConversation: (id: string) => void;
  onOpenQrLock: () => void;
  typingConversationIds: string[];
  drafts?: Record<string, string>;
}

const FILTER_TABS: { id: ChatFilter; label: string }[] = [
  { id: 'all', label: 'Toutes' },
  { id: 'unread', label: 'Non lues' },
  { id: 'favorites', label: 'Favoris' },
  { id: 'groups', label: 'Groupes' },
];

export function ConversationList({
  conversations,
  activeConversationId,
  searchQuery,
  onSearchChange,
  filter,
  onFilterChange,
  showArchived,
  onSelectConversation,
  onOpenNewChat,
  onTogglePin,
  onToggleArchive,
  onToggleFavorite,
  onToggleUnread,
  onDeleteConversation,
  onOpenQrLock,
  typingConversationIds,
  drafts = {},
}: ConversationListProps) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
    }
    if (openMenuId) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [openMenuId]);

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#111B21]">
      {/* Header */}
      <header className="h-16 px-4 flex items-center justify-between gap-3 shrink-0 bg-white dark:bg-[#111B21]">
        <div className="flex items-center gap-2.5 min-w-0">
          {!showArchived && (
            <span className="md:hidden shrink-0">
              <BrandLogo size={28} />
            </span>
          )}
          <h1 className="text-[21px] font-bold tracking-tight text-[#172B3A] dark:text-[#E9EDEF] truncate">
            {showArchived ? 'Archives' : 'MasoloApp'}
          </h1>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!showArchived && (
            <>
              <button
                type="button"
                onClick={() => onOpenNewChat('group')}
                aria-label="Nouveau groupe"
                title="Nouveau groupe"
                className="w-10 h-10 rounded-full flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#F3F5F6] dark:hover:bg-[#202C33] transition-colors focus-visible:outline-2 focus-visible:outline-[#087F69]"
              >
                <Users className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => onOpenNewChat('direct')}
                aria-label="Nouvelle discussion"
                title="Nouvelle discussion"
                className="w-10 h-10 rounded-full flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#F3F5F6] dark:hover:bg-[#202C33] transition-colors focus-visible:outline-2 focus-visible:outline-[#087F69]"
              >
                <MessageSquarePlus className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={onOpenQrLock}
                aria-label="QR Code & Partage MasoloApp"
                title="QR Code & Partage MasoloApp"
                className="w-10 h-10 rounded-full flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#F3F5F6] dark:hover:bg-[#202C33] transition-colors focus-visible:outline-2 focus-visible:outline-[#087F69]"
              >
                <QrCode className="w-[18px] h-[18px]" />
              </button>
            </>
          )}
        </div>
      </header>

      {/* Search bar */}
      <div className="px-3 pb-2.5 shrink-0">
        <div className="relative flex items-center">
          <Search
            className="w-4 h-4 text-[#667085] dark:text-[#8696A0] absolute left-3.5 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Rechercher ou démarrer une discussion"
            aria-label="Rechercher une discussion"
            className="w-full h-10 pl-10 pr-9 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] placeholder:text-[#667085] dark:placeholder:text-[#8696A0] border border-transparent focus:border-[#087F69] dark:focus:border-[#00A884] focus:bg-white dark:focus:bg-[#111B21] focus:outline-none transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Effacer la recherche"
              className="absolute right-2 w-7 h-7 rounded-full flex items-center justify-center text-[#667085] dark:text-[#8696A0] hover:bg-[#E2E8F0] dark:hover:bg-[#2A3942]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Filter buttons */}
      {!showArchived && (
        <div
          className="px-3 pb-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0 border-b border-[#E2E8F0] dark:border-[#222E35]"
          role="tablist"
          aria-label="Filtrer les discussions"
        >
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onFilterChange(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-[#087F69] ${
                  active
                    ? 'bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884]'
                    : 'bg-[#F3F5F6] dark:bg-[#202C33] text-[#667085] dark:text-[#AEBAC1] hover:bg-[#E2E8F0] dark:hover:bg-[#2A3942]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Conversation list */}
      <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-[#F3F5F6] dark:divide-[#222E35]/70">
        {conversations.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
              {searchQuery
                ? 'Aucune discussion trouvée'
                : showArchived
                ? 'Aucune discussion archivée'
                : filter !== 'all'
                ? 'Aucune discussion dans ce filtre'
                : 'Aucune discussion pour le moment'}
            </p>
            <p className="mt-1.5 text-xs text-[#667085] dark:text-[#8696A0] leading-relaxed">
              {searchQuery
                ? 'Essayez un autre nom, mot-clé ou numéro.'
                : showArchived
                ? 'Les discussions archivées apparaîtront ici.'
                : filter !== 'all'
                ? 'Réinitialisez le filtre pour voir vos discussions.'
                : 'Retrouvez vos proches inscrits sur MasoloApp par e-mail, numéro de téléphone, @nom ou QR code pour discuter en direct.'}
            </p>
            {(searchQuery || filter !== 'all') && !showArchived ? (
              <button
                type="button"
                onClick={() => {
                  onSearchChange('');
                  onFilterChange('all');
                }}
                className="mt-4 px-4 py-2 rounded-lg text-xs font-semibold bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] hover:opacity-90 transition-opacity"
              >
                Afficher toutes les discussions
              </button>
            ) : (
              !showArchived && (
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenNewChat('direct')}
                    className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] hover:opacity-95 transition-opacity inline-flex items-center gap-1.5"
                  >
                    <MessageSquarePlus className="w-4 h-4" />
                    <span>Démarrer une discussion</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenQrLock}
                    className="px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-[#F3F5F6] dark:bg-[#202C33] text-[#172B3A] dark:text-[#E9EDEF] hover:bg-[#E2E8F0] dark:hover:bg-[#2A3942] transition-colors inline-flex items-center gap-1.5"
                  >
                    <QrCode className="w-4 h-4 text-[#087F69] dark:text-[#00A884]" />
                    <span>Partager / QR Code</span>
                  </button>
                </div>
              )
            )}
          </div>
        ) : (
          conversations.map((conv) => {
            const lastMsg = getLastMessage(conv);
            const isActive = conv.id === activeConversationId;
            const isTyping = typingConversationIds.includes(conv.id);
            const isOutgoing = lastMsg?.senderId === 'me';
            const preview = getMessagePreviewText(lastMsg);
            const convDraft = (drafts[conv.id] ?? conv.draft ?? '').trim();

            return (
              <div
                key={conv.id}
                className={`group relative flex items-center transition-colors ${
                  isActive
                    ? 'bg-[#F3F5F6] dark:bg-[#2A3942]'
                    : 'hover:bg-[#F3F5F6]/60 dark:hover:bg-[#202C33]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectConversation(conv.id)}
                  aria-current={isActive ? 'true' : undefined}
                  className="flex-1 min-w-0 flex items-center gap-3 px-3.5 py-3 text-left focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#087F69]"
                >
                  <div className="relative shrink-0">
                    <Avatar
                      name={conv.name}
                      initials={conv.initials}
                      avatarUrl={conv.avatarUrl}
                      accentColor={conv.accentColor}
                      isGroup={conv.isGroup}
                      size="lg"
                    />
                    {conv.isOnline && !conv.isGroup && (
                      <span
                        title="En ligne"
                        className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[#087F69] dark:bg-[#00A884] ring-2 ring-white dark:ring-[#111B21]"
                      />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[15px] font-medium text-[#172B3A] dark:text-[#E9EDEF] truncate">
                        {conv.name}
                      </span>
                      <span
                        className={`text-[12px] shrink-0 tabular-nums ${
                          conv.unreadCount > 0
                            ? 'font-semibold text-[#087F69] dark:text-[#00A884]'
                            : 'text-[#667085] dark:text-[#8696A0]'
                        }`}
                      >
                        {lastMsg ? formatConversationTimestamp(lastMsg.timestamp) : ''}
                      </span>
                    </div>

                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 min-w-0 text-[13px] text-[#667085] dark:text-[#8696A0]">
                        {isTyping ? (
                          <span className="text-[#087F69] dark:text-[#00A884] font-medium truncate">
                            est en train d’écrire…
                          </span>
                        ) : convDraft ? (
                          <span className="truncate">
                            <span className="text-red-600 dark:text-red-400 font-semibold">
                              Brouillon :{' '}
                            </span>
                            <span>{convDraft}</span>
                          </span>
                        ) : (
                          <>
                            {isOutgoing && lastMsg && !lastMsg.deleted && (
                              <span className="shrink-0">
                                {lastMsg.status === 'pending' ? (
                                  <Clock className="w-3.5 h-3.5 text-amber-500" aria-label="En attente" />
                                ) : lastMsg.status === 'read' ? (
                                  <CheckCheck className="w-4 h-4 text-[#087F69] dark:text-[#53BDEB]" aria-label="Lu" />
                                ) : lastMsg.status === 'delivered' ? (
                                  <CheckCheck className="w-4 h-4 text-[#667085] dark:text-[#8696A0]" aria-label="Distribué" />
                                ) : (
                                  <Check className="w-4 h-4 text-[#667085] dark:text-[#8696A0]" aria-label="Envoyé" />
                                )}
                              </span>
                            )}
                            {lastMsg?.kind === 'image' && !lastMsg.deleted && (
                              <ImageIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            )}
                            {lastMsg?.kind === 'video' && !lastMsg.deleted && (
                              <Video className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            )}
                            {lastMsg?.kind === 'voice' && !lastMsg.deleted && (
                              <Mic className="w-3.5 h-3.5 shrink-0 text-[#087F69] dark:text-[#00A884]" aria-hidden="true" />
                            )}
                            {lastMsg?.kind === 'document' && !lastMsg.deleted && (
                              <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            )}
                            {lastMsg?.kind === 'poll' && !lastMsg.deleted && (
                              <BarChart2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            )}
                            {lastMsg?.kind === 'sticker' && !lastMsg.deleted && (
                              <Smile className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            )}
                            <span className="truncate">
                              {conv.isGroup && lastMsg && !lastMsg.deleted && !isOutgoing
                                ? `${lastMsg.senderName.split(' ')[0]} : ${preview}`
                                : preview}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 pr-5 group-hover:pr-6 transition-all">
                        {conv.muted && (
                          <BellOff className="w-3.5 h-3.5 text-[#8696A0]" aria-label="Notifications coupées" />
                        )}
                        {conv.pinned && (
                          <Pin className="w-3.5 h-3.5 text-[#8696A0] rotate-45" aria-label="Épinglée" />
                        )}
                        {conv.unreadCount > 0 && (
                          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-[11px] font-semibold flex items-center justify-center tabular-nums">
                            {conv.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </button>

                {/* Row quick-actions trigger */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpenMenuId(openMenuId === conv.id ? null : conv.id);
                  }}
                  aria-label={`Options pour ${conv.name}`}
                  aria-expanded={openMenuId === conv.id}
                  className={`absolute right-2 bottom-2.5 w-7 h-7 rounded-full flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#E2E8F0] dark:hover:bg-[#374248] transition-opacity focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[#087F69] ${
                    openMenuId === conv.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                  }`}
                >
                  <ChevronDown className="w-4 h-4" />
                </button>

                {openMenuId === conv.id && (
                  <div
                    ref={menuRef}
                    role="menu"
                    className="absolute right-3 top-12 z-30 w-52 py-1.5 rounded-xl bg-white dark:bg-[#233138] shadow-lg border border-[#E2E8F0] dark:border-[#313D45] text-sm text-[#172B3A] dark:text-[#E9EDEF]"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onTogglePin(conv.id);
                        setOpenMenuId(null);
                      }}
                      className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#F3F5F6] dark:hover:bg-[#182229] text-left"
                    >
                      {conv.pinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
                      <span>{conv.pinned ? 'Désépingler' : 'Épingler la discussion'}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onToggleFavorite(conv.id);
                        setOpenMenuId(null);
                      }}
                      className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#F3F5F6] dark:hover:bg-[#182229] text-left"
                    >
                      <Star className={`w-4 h-4 ${conv.favorite ? 'fill-amber-400 text-amber-500' : ''}`} />
                      <span>{conv.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onToggleUnread(conv.id);
                        setOpenMenuId(null);
                      }}
                      className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#F3F5F6] dark:hover:bg-[#182229] text-left"
                    >
                      <CheckCheck className="w-4 h-4" />
                      <span>{conv.unreadCount > 0 ? 'Marquer comme lu' : 'Marquer comme non lu'}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onToggleArchive(conv.id);
                        setOpenMenuId(null);
                      }}
                      className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#F3F5F6] dark:hover:bg-[#182229] text-left"
                    >
                      {conv.archived ? <ArchiveRestore className="w-4 h-4" /> : <Archive className="w-4 h-4" />}
                      <span>{conv.archived ? 'Désarchiver' : 'Archiver la discussion'}</span>
                    </button>
                    <div className="my-1 border-t border-[#E2E8F0] dark:border-[#313D45]" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onDeleteConversation(conv.id);
                        setOpenMenuId(null);
                      }}
                      className="w-full px-3.5 py-2 flex items-center gap-2.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-left"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Supprimer</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
