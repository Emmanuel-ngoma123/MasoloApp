import { useState } from 'react';
import {
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Video,
} from 'lucide-react';
import {
  formatConversationTimestamp,
  formatDuration,
  formatTime24,
  type CallRecord,
  type Conversation,
} from '../utils/chatLogic';
import { Avatar } from './Avatar';

interface CallsPanelProps {
  calls: CallRecord[];
  conversations: Conversation[];
  onStartCall: (conversationId: string, callType: 'audio' | 'video') => void;
}

export function CallsPanel({ calls, conversations, onStartCall }: CallsPanelProps) {
  const [filter, setFilter] = useState<'all' | 'missed'>('all');
  const [showQuickCallPicker, setShowQuickCallPicker] = useState(false);

  const visibleCalls =
    filter === 'missed'
      ? calls.filter((c) => c.status === 'missed' || c.status === 'rejected')
      : calls;

  const directConversations = conversations.filter((c) => !c.isGroup && !c.archived);

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#111B21]">
      <header className="h-16 px-4 flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#222E35] shrink-0">
        <h1 className="text-[21px] font-bold tracking-tight text-[#172B3A] dark:text-[#E9EDEF]">
          Appels
        </h1>
        <button
          type="button"
          onClick={() => setShowQuickCallPicker((v) => !v)}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] hover:opacity-95 inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <Phone className="w-3.5 h-3.5" />
          <span>Nouvel appel</span>
        </button>
      </header>

      <div className="px-3 py-2.5 flex items-center gap-2 border-b border-[#E2E8F0] dark:border-[#222E35] shrink-0">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
            filter === 'all'
              ? 'bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884]'
              : 'bg-[#F3F5F6] dark:bg-[#202C33] text-[#667085] dark:text-[#AEBAC1]'
          }`}
        >
          Tous ({calls.length})
        </button>
        <button
          type="button"
          onClick={() => setFilter('missed')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
            filter === 'missed'
              ? 'bg-red-100 dark:bg-red-950/40 text-red-700 dark:text-red-300'
              : 'bg-[#F3F5F6] dark:bg-[#202C33] text-[#667085] dark:text-[#AEBAC1]'
          }`}
        >
          Manqués ({calls.filter((c) => c.status === 'missed' || c.status === 'rejected').length})
        </button>
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-[#F3F5F6] dark:divide-[#222E35]">
        {showQuickCallPicker && (
          <div className="p-3 bg-[#F3F5F6] dark:bg-[#182229] space-y-2">
            <div className="text-xs font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
              Appeler un contact récent
            </div>
            {directConversations.length === 0 ? (
              <p className="text-xs text-[#667085] dark:text-[#8696A0]">
                Démarrez d’abord une discussion pour passer un appel.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto custom-scrollbar">
                {directConversations.slice(0, 6).map((conv) => (
                  <div
                    key={conv.id}
                    className="flex items-center justify-between gap-2 p-2 rounded-lg bg-white dark:bg-[#111B21]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar
                        name={conv.name}
                        initials={conv.initials}
                        avatarUrl={conv.avatarUrl}
                        accentColor={conv.accentColor}
                        size="sm"
                      />
                      <span className="text-xs font-semibold text-[#172B3A] dark:text-[#E9EDEF] truncate">
                        {conv.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setShowQuickCallPicker(false);
                          onStartCall(conv.id, 'audio');
                        }}
                        aria-label={`Appel audio avec ${conv.name}`}
                        className="w-8 h-8 rounded-full bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884] flex items-center justify-center"
                      >
                        <Phone className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowQuickCallPicker(false);
                          onStartCall(conv.id, 'video');
                        }}
                        aria-label={`Appel vidéo avec ${conv.name}`}
                        className="w-8 h-8 rounded-full bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884] flex items-center justify-center"
                      >
                        <Video className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {visibleCalls.length === 0 ? (
          <div className="px-6 py-14 text-center space-y-2.5">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884] flex items-center justify-center">
              <Phone className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
              {filter === 'missed' ? 'Aucun appel manqué' : 'Aucun appel récent'}
            </p>
            <p className="text-xs text-[#667085] dark:text-[#8696A0]">
              Passez des appels audio et vidéo chiffrés en WebRTC directement depuis MasoloApp.
            </p>
          </div>
        ) : (
          visibleCalls.map((call) => {
            const isMissed = call.status === 'missed' || call.status === 'rejected';
            const StatusIcon = isMissed
              ? PhoneMissed
              : call.direction === 'outgoing'
              ? PhoneOutgoing
              : PhoneIncoming;

            return (
              <div
                key={call.id}
                className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#F3F5F6] dark:hover:bg-[#202C33] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    name={call.peerName}
                    initials={call.peerInitials}
                    avatarUrl={call.peerAvatarUrl}
                    accentColor={call.peerAccentColor}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div
                      className={`text-sm font-semibold truncate ${
                        isMissed
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-[#172B3A] dark:text-[#E9EDEF]'
                      }`}
                    >
                      {call.peerName}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[#667085] dark:text-[#8696A0] tabular-nums">
                      <StatusIcon
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isMissed
                            ? 'text-red-500'
                            : 'text-[#087F69] dark:text-[#00A884]'
                        }`}
                      />
                      <span>
                        {call.direction === 'outgoing' ? 'Sortant' : 'Entrant'} ·{' '}
                        {call.status === 'completed'
                          ? formatDuration(call.durationSec)
                          : call.status === 'missed'
                          ? 'Manqué'
                          : call.status === 'rejected'
                          ? 'Refusé'
                          : 'En cours'}
                      </span>
                      <span>·</span>
                      <span>
                        {formatConversationTimestamp(call.startedAt) === formatTime24(call.startedAt)
                          ? `Aujourd’hui · ${formatTime24(call.startedAt)}`
                          : `${formatConversationTimestamp(call.startedAt)} · ${formatTime24(call.startedAt)}`}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onStartCall(call.conversationId, 'audio')}
                    aria-label={`Rappeler ${call.peerName} en audio`}
                    className="w-9 h-9 rounded-full flex items-center justify-center text-[#087F69] dark:text-[#00A884] hover:bg-[#DDF7E5] dark:hover:bg-[#00A884]/20"
                  >
                    <Phone className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartCall(call.conversationId, 'video')}
                    aria-label={`Rappeler ${call.peerName} en vidéo`}
                    className="w-9 h-9 rounded-full flex items-center justify-center text-[#087F69] dark:text-[#00A884] hover:bg-[#DDF7E5] dark:hover:bg-[#00A884]/20"
                  >
                    <Video className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
