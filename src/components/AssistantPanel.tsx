import { useState } from 'react';
import {
  ArrowRight,
  CheckCheck,
  Loader2,
  SendHorizontal,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { api } from '../services/api';
import type { Conversation } from '../utils/chatLogic';

interface AssistantPanelProps {
  activeConversation: Conversation | null;
  onInsertDraft: (text: string) => void;
}

interface AssistantTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  suggestions?: string[];
}

export function AssistantPanel({
  activeConversation,
  onInsertDraft,
}: AssistantPanelProps) {
  const [prompt, setPrompt] = useState('');
  const [tone, setTone] = useState<'professionnel' | 'chaleureux' | 'concis'>('professionnel');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [turns, setTurns] = useState<AssistantTurn[]>([
    {
      id: 'intro',
      role: 'assistant',
      text: 'Bonjour ! Je suis l’Assistant IA MasoloApp propulsé par Gemini. Je peux résumer la conversation ouverte, corriger ou reformuler vos messages et vous proposer des réponses adaptées.',
    },
  ]);

  const contextLines = (activeConversation?.messages ?? [])
    .filter((m) => !m.deleted && m.text.trim())
    .slice(-12)
    .map((m) => `${m.senderId === 'me' ? 'Moi' : m.senderName}: ${m.text}`);

  const runAssist = async (
    mode: 'chat' | 'proofread' | 'reformulate' | 'summarize' | 'suggest_replies' | 'draft',
    label: string,
    customText?: string
  ) => {
    setErrorMsg(null);
    setLoading(true);
    setTurns((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: label },
    ]);

    try {
      const res = await api.aiAssist({
        mode,
        prompt: customText ?? prompt,
        text: customText ?? prompt,
        contextMessages: contextLines,
        tone,
      });
      setTurns((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.result,
          suggestions: res.suggestions,
        },
      ]);
      if (mode === 'chat' || mode === 'draft') {
        setPrompt('');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur de l’Assistant IA.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#F3F5F6] dark:bg-[#0B141A]">
      <header className="h-16 px-4 sm:px-6 flex items-center justify-between bg-white dark:bg-[#202C33] border-b border-[#E2E8F0] dark:border-[#222E35] shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884] flex items-center justify-center">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-[#172B3A] dark:text-[#E9EDEF]">
              Assistant IA MasoloApp
            </h1>
            <p className="text-xs text-[#667085] dark:text-[#8696A0]">
              {activeConversation
                ? `Contexte actif : ${activeConversation.name}`
                : 'Aucune discussion sélectionnée — mode libre'}
            </p>
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-[#667085] dark:text-[#AEBAC1]">
          <span className="hidden sm:inline">Ton :</span>
          <select
            value={tone}
            onChange={(e) => setTone(e.target.value as typeof tone)}
            aria-label="Ton des suggestions IA"
            className="h-8 px-2.5 rounded-lg bg-[#F3F5F6] dark:bg-[#111B21] text-xs font-medium text-[#172B3A] dark:text-[#E9EDEF] border border-[#E2E8F0] dark:border-[#2A3942]"
          >
            <option value="professionnel">Professionnel</option>
            <option value="chaleureux">Chaleureux</option>
            <option value="concis">Concis</option>
          </select>
        </label>
      </header>

      {/* Quick Actions */}
      <div className="px-4 sm:px-6 py-3 bg-white dark:bg-[#111B21] border-b border-[#E2E8F0] dark:border-[#222E35] flex flex-wrap items-center gap-2 shrink-0">
        <button
          type="button"
          disabled={loading || contextLines.length === 0}
          onClick={() =>
            void runAssist('summarize', 'Résumer la discussion active')
          }
          className="px-3 py-1.5 rounded-lg bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884] text-xs font-semibold disabled:opacity-40 inline-flex items-center gap-1.5"
        >
          <Wand2 className="w-3.5 h-3.5" />
          <span>Résumer la discussion</span>
        </button>
        <button
          type="button"
          disabled={loading || contextLines.length === 0}
          onClick={() =>
            void runAssist('suggest_replies', 'Proposer 3 réponses rapides')
          }
          className="px-3 py-1.5 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-[#172B3A] dark:text-[#E9EDEF] text-xs font-semibold disabled:opacity-40 inline-flex items-center gap-1.5"
        >
          <CheckCheck className="w-3.5 h-3.5 text-[#087F69]" />
          <span>Suggérer 3 réponses</span>
        </button>
        <button
          type="button"
          disabled={loading || !prompt.trim()}
          onClick={() =>
            void runAssist('proofread', `Corriger : « ${prompt.trim()} »`, prompt.trim())
          }
          className="px-3 py-1.5 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-[#172B3A] dark:text-[#E9EDEF] text-xs font-semibold disabled:opacity-40"
        >
          Corriger mon brouillon
        </button>
        <button
          type="button"
          disabled={loading || !prompt.trim()}
          onClick={() =>
            void runAssist('reformulate', `Reformuler (${tone}) : « ${prompt.trim()} »`, prompt.trim())
          }
          className="px-3 py-1.5 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-[#172B3A] dark:text-[#E9EDEF] text-xs font-semibold disabled:opacity-40"
        >
          Reformuler
        </button>
      </div>

      {/* Conversation History */}
      <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 space-y-4">
        {turns.map((turn) => (
          <div
            key={turn.id}
            className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-2xl rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-xs ${
                turn.role === 'user'
                  ? 'bg-[#087F69] text-white'
                  : 'bg-white dark:bg-[#202C33] text-[#172B3A] dark:text-[#E9EDEF] border border-[#E2E8F0] dark:border-[#2A3942]'
              }`}
            >
              <p className="whitespace-pre-wrap">{turn.text}</p>

              {turn.suggestions && turn.suggestions.length > 0 && (
                <div className="mt-3 space-y-1.5 pt-2.5 border-t border-[#E2E8F0] dark:border-[#2A3942]">
                  {turn.suggestions.map((sug, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => onInsertDraft(sug)}
                      className="w-full text-left px-3 py-2 rounded-xl bg-[#DDF7E5]/60 dark:bg-[#00A884]/15 hover:bg-[#DDF7E5] text-xs font-medium text-[#172B3A] dark:text-[#E9EDEF] flex items-center justify-between gap-2"
                    >
                      <span>{sug}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#087F69] shrink-0" />
                    </button>
                  ))}
                </div>
              )}

              {turn.role === 'assistant' && turn.id !== 'intro' && activeConversation && !turn.suggestions?.length && (
                <div className="mt-2.5 pt-2 border-t border-[#E2E8F0] dark:border-[#2A3942] flex justify-end">
                  <button
                    type="button"
                    onClick={() => onInsertDraft(turn.text)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#087F69] dark:text-[#00A884] hover:underline"
                  >
                    <span>Insérer dans « {activeConversation.name} »</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-[#087F69] dark:text-[#00A884]">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Réflexion Gemini en cours…</span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!prompt.trim() || loading) return;
          void runAssist('chat', prompt.trim(), prompt.trim());
        }}
        className="p-3 sm:p-4 bg-white dark:bg-[#202C33] border-t border-[#E2E8F0] dark:border-[#222E35] flex items-center gap-2 shrink-0"
      >
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Demandez à l’Assistant IA MasoloApp ou collez un texte à améliorer…"
          aria-label="Prompt pour l’Assistant IA"
          className="flex-1 h-11 px-4 rounded-xl bg-[#F3F5F6] dark:bg-[#111B21] text-sm text-[#172B3A] dark:text-[#E9EDEF] placeholder:text-[#667085] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
        />
        <button
          type="submit"
          disabled={loading || !prompt.trim()}
          aria-label="Envoyer à l’Assistant IA"
          className="h-11 px-4 rounded-xl bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-sm font-semibold disabled:opacity-40 inline-flex items-center gap-2 shrink-0"
        >
          <SendHorizontal className="w-4 h-4" />
          <span className="hidden sm:inline">Envoyer</span>
        </button>
      </form>
    </div>
  );
}
