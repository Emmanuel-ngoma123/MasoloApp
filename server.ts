import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import { getDb } from './server/db.ts';
import { RealtimeHub } from './server/realtime.ts';
import { createApiRouter } from './server/routes.ts';
import { extractAuthToken, hashSessionToken, verifyCsrfForCookieRequest } from './server/auth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_LANGUAGES: Record<string, string> = {
  fr: 'French',
  en: 'English',
  es: 'Spanish',
  de: 'German',
  it: 'Italian',
  pt: 'Portuguese',
  ar: 'Arabic',
  ja: 'Japanese',
};

const LANGUAGE_NAMES_FR: Record<string, string> = {
  French: 'français',
  English: 'anglais',
  Spanish: 'espagnol',
  German: 'allemand',
  Italian: 'italien',
  Portuguese: 'portugais',
  Arabic: 'arabe',
  Japanese: 'japonais',
};

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use('/api/v1/media', express.json({ limit: '10mb' }));
  app.use('/api/ai/transcribe', express.json({ limit: '10mb' }));
  app.use(express.json({ limit: '1mb' }));

  const db = getDb();
  const hub = new RealtimeHub(db);
  app.use('/api/v1', createApiRouter(db, hub));

  function authenticateAiUser(req: Request, res: Response): string | null {
    const { token, viaCookie } = extractAuthToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentification requise pour utiliser l’Assistant IA.' });
      return null;
    }
    if (viaCookie && !verifyCsrfForCookieRequest(req)) {
      res.status(403).json({ error: 'Requête non autorisée (vérification CSRF).' });
      return null;
    }
    const tokenHash = hashSessionToken(token);
    const row = db
      .prepare(
        `SELECT s.user_id, u.account_status
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.revoked_at IS NULL`
      )
      .get(tokenHash) as { user_id: string; account_status: string } | undefined;

    if (!row || row.account_status === 'suspended') {
      res.status(401).json({ error: 'Session invalide ou compte suspendu.' });
      return null;
    }
    return row.user_id;
  }

  function extractJsonPayload(raw: string): string {
    return raw
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }

  function extractUpstreamStatus(err: unknown): number | undefined {
    if (!err || typeof err !== 'object') return undefined;
    const record = err as { status?: unknown; statusCode?: unknown };
    if (typeof record.status === 'number') return record.status;
    if (typeof record.statusCode === 'number') return record.statusCode;
    const message = err instanceof Error ? err.message : '';
    if (message.includes('403') || message.includes('PERMISSION_DENIED')) return 403;
    if (message.includes('400') || message.includes('API_KEY_INVALID')) return 400;
    if (message.includes('429') || message.includes('RESOURCE_EXHAUSTED')) return 429;
    return undefined;
  }

  app.post('/api/translate', async (req: Request, res: Response) => {
    const body = req.body as { text?: unknown; targetLanguage?: unknown } | undefined;
    const rawText = typeof body?.text === 'string' ? body.text.trim() : '';
    const targetLang =
      typeof body?.targetLanguage === 'string' ? body.targetLanguage.trim().toLowerCase() : 'fr';

    if (!rawText) {
      res.status(400).json({ error: 'Le texte à traduire est requis.' });
      return;
    }

    if (rawText.length > 4000) {
      res.status(400).json({ error: 'Le message dépasse la taille maximale autorisée (4000 caractères).' });
      return;
    }

    const targetLanguageName = ALLOWED_LANGUAGES[targetLang];
    if (!targetLanguageName) {
      res.status(400).json({ error: 'Langue cible non prise en charge.' });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Service de traduction indisponible : clé API Gemini non configurée dans les secrets.',
      });
      return;
    }

    const runTranslationAttempt = async () => {
      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('TRANSLATION_TIMEOUT')), 12000);
      });

      const response = await Promise.race([
        ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: `Translate the following chat message into ${targetLanguageName}. Preserve tone, formatting, and emojis.\n\nMessage:\n${rawText}`,
          config: {
            systemInstruction:
              'You are a precise real-time chat translator. Detect the source language name in English (e.g., English, French, Spanish, German, Italian, Portuguese, Arabic, Japanese) and provide a natural translation in the requested target language. Return valid JSON only.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                detectedLanguage: {
                  type: Type.STRING,
                  description: 'Detected source language name in English.',
                },
                translatedText: {
                  type: Type.STRING,
                  description: 'Natural translation in the target language.',
                },
              },
              required: ['detectedLanguage', 'translatedText'],
            },
          },
        }),
        timeoutPromise,
      ]);

      const cleanedJson = extractJsonPayload(response.text ?? '');
      if (!cleanedJson) {
        throw new Error('EMPTY_TRANSLATION_RESPONSE');
      }

      const parsed = JSON.parse(cleanedJson) as {
        detectedLanguage?: string;
        translatedText?: string;
      };

      const detectedEng = (parsed.detectedLanguage ?? 'Unknown').trim();
      const detectedFr = LANGUAGE_NAMES_FR[detectedEng] ?? detectedEng;
      const translatedText = (parsed.translatedText ?? '').trim();

      if (!translatedText) {
        throw new Error('MISSING_TRANSLATED_TEXT');
      }

      return {
        translatedText,
        detectedLanguage: detectedFr,
        targetLanguage: targetLang,
      };
    };

    try {
      let result;
      try {
        result = await runTranslationAttempt();
      } catch (firstErr) {
        const status = extractUpstreamStatus(firstErr);
        if (status === 400 || status === 403) {
          throw firstErr;
        }
        await new Promise((resolve) => setTimeout(resolve, 1500));
        result = await runTranslationAttempt();
      }

      res.json(result);
    } catch (err) {
      const status = extractUpstreamStatus(err);
      console.error('Translation API error:', err instanceof Error ? err.message : 'Unknown error');
      if (status === 400 || status === 403) {
        res.status(status).json({
          error: 'Clé API Gemini invalide ou non autorisée. Vérifiez Settings > Secrets.',
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error: 'Limite de requêtes atteinte. Réessayez dans quelques instants.',
        });
        return;
      }
      res.status(502).json({
        error: 'La traduction a échoué temporairement. Veuillez réessayer.',
      });
    }
  });

  app.post('/api/translate/batch', async (req: Request, res: Response) => {
    const body = req.body as { items?: unknown; targetLanguage?: unknown } | undefined;
    const rawItems = Array.isArray(body?.items) ? body.items : [];
    const targetLang =
      typeof body?.targetLanguage === 'string' ? body.targetLanguage.trim().toLowerCase() : 'fr';

    const targetLanguageName = ALLOWED_LANGUAGES[targetLang];
    if (!targetLanguageName) {
      res.status(400).json({ error: 'Langue cible non prise en charge.' });
      return;
    }

    const items = rawItems
      .filter(
        (item): item is { id: string; text: string } =>
          Boolean(item) &&
          typeof (item as { id?: unknown }).id === 'string' &&
          typeof (item as { text?: unknown }).text === 'string'
      )
      .map((item) => ({
        id: item.id.trim(),
        text: item.text.trim(),
      }))
      .filter((item) => item.id.length > 0 && item.text.length > 0 && item.text.length <= 4000)
      .slice(0, 15);

    if (items.length === 0) {
      res.status(400).json({ error: 'Aucun message valide à traduire.' });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Service de traduction indisponible : clé API Gemini non configurée dans les secrets.',
      });
      return;
    }

    const runBatchAttempt = async () => {
      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('TRANSLATION_TIMEOUT')), 15000);
      });

      const response = await Promise.race([
        ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: `Translate each chat message below into ${targetLanguageName}. Preserve tone, formatting, emojis, and exact message id.\n\nMessages JSON:\n${JSON.stringify(items)}`,
          config: {
            systemInstruction:
              'You are a precise real-time chat translator. For every message item, detect the source language name in English and translate the text into the requested target language. Return valid JSON only.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                translations: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      detectedLanguage: { type: Type.STRING },
                      translatedText: { type: Type.STRING },
                    },
                    required: ['id', 'detectedLanguage', 'translatedText'],
                  },
                },
              },
              required: ['translations'],
            },
          },
        }),
        timeoutPromise,
      ]);

      const cleanedJson = extractJsonPayload(response.text ?? '');
      if (!cleanedJson) {
        throw new Error('EMPTY_TRANSLATION_RESPONSE');
      }

      const parsed = JSON.parse(cleanedJson) as {
        translations?: Array<{
          id?: string;
          detectedLanguage?: string;
          translatedText?: string;
        }>;
      };

      const list = Array.isArray(parsed.translations) ? parsed.translations : [];
      const mapped = list
        .filter((entry) => typeof entry.id === 'string' && typeof entry.translatedText === 'string')
        .map((entry) => {
          const detectedEng = (entry.detectedLanguage ?? 'Unknown').trim();
          return {
            id: entry.id!.trim(),
            detectedLanguage: LANGUAGE_NAMES_FR[detectedEng] ?? detectedEng,
            translatedText: entry.translatedText!.trim(),
            targetLanguage: targetLang,
          };
        })
        .filter((entry) => entry.id && entry.translatedText);

      if (mapped.length === 0) {
        throw new Error('MISSING_TRANSLATED_TEXT');
      }

      return { translations: mapped };
    };

    try {
      let result;
      try {
        result = await runBatchAttempt();
      } catch (firstErr) {
        const status = extractUpstreamStatus(firstErr);
        if (status === 400 || status === 403) {
          throw firstErr;
        }
        await new Promise((resolve) => setTimeout(resolve, 1500));
        result = await runBatchAttempt();
      }

      res.json(result);
    } catch (err) {
      const status = extractUpstreamStatus(err);
      console.error('Batch translation API error:', err instanceof Error ? err.message : 'Unknown error');
      if (status === 400 || status === 403) {
        res.status(status).json({
          error: 'Clé API Gemini invalide ou non autorisée. Vérifiez Settings > Secrets.',
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error: 'Limite de requêtes atteinte. Réessayez dans quelques instants.',
        });
        return;
      }
      res.status(502).json({
        error: 'La traduction a échoué temporairement. Veuillez réessayer.',
      });
    }
  });

  app.post('/api/ai/assist', async (req: Request, res: Response) => {
    const userId = authenticateAiUser(req, res);
    if (!userId) return;

    const body = req.body as {
      mode?: unknown;
      prompt?: unknown;
      text?: unknown;
      contextMessages?: unknown;
      tone?: unknown;
    } | undefined;

    const mode = typeof body?.mode === 'string' ? body.mode.trim() : 'chat';
    const rawPrompt = typeof body?.prompt === 'string' ? body.prompt.trim().slice(0, 3000) : '';
    const rawText = typeof body?.text === 'string' ? body.text.trim().slice(0, 4000) : '';
    const tone = typeof body?.tone === 'string' ? body.tone.trim().slice(0, 40) : 'professionnel et chaleureux';
    const contextList = Array.isArray(body?.contextMessages)
      ? body.contextMessages
          .filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
          .slice(-18)
          .map((m) => m.trim().slice(0, 500))
      : [];

    if (!rawPrompt && !rawText && contextList.length === 0) {
      res.status(400).json({ error: 'Fournissez un texte, une question ou des messages à analyser.' });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Assistant IA indisponible : clé API Gemini non configurée dans les secrets.',
      });
      return;
    }

    try {
      if (mode === 'suggest_replies') {
        const transcript = contextList.join('\n') || rawText || rawPrompt;
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Conversation récente :\n${transcript}\n\nPropose exactement 3 réponses courtes, naturelles et pertinentes en français (ou dans la langue de l'interlocuteur).`,
          config: {
            systemInstruction:
              'You are MasoloApp Assistant IA. Propose concise, natural, helpful chat reply suggestions. Return valid JSON only.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                suggestions: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['suggestions'],
            },
          },
        });
        const parsed = JSON.parse(extractJsonPayload(response.text ?? '{}')) as {
          suggestions?: string[];
        };
        const suggestions = Array.isArray(parsed.suggestions)
          ? parsed.suggestions.filter((s) => typeof s === 'string' && s.trim()).slice(0, 4)
          : [];
        if (suggestions.length === 0) {
          throw new Error('EMPTY_SUGGESTIONS');
        }
        res.json({ result: suggestions[0], suggestions });
        return;
      }

      let instruction = 'Tu es l’Assistant IA intégré à MasoloApp. Réponds de manière claire, concise et utile en français.';
      let content = rawPrompt || rawText;

      if (mode === 'proofread') {
        instruction =
          'Tu es un correcteur expert. Corrige l’orthographe, la grammaire et la ponctuation sans dénaturer le sens. Renvoie uniquement le texte corrigé prêt à être envoyé.';
        content = rawText || rawPrompt;
      } else if (mode === 'reformulate') {
        instruction = `Tu es un assistant de rédaction. Reformule ce message avec un ton ${tone}, naturel et clair. Renvoie uniquement la version reformulée.`;
        content = rawText || rawPrompt;
      } else if (mode === 'summarize') {
        instruction =
          'Tu es l’Assistant IA MasoloApp. Résume de façon structurée les points clés, décisions et prochaines étapes de cette discussion.';
        content = `Messages de la conversation :\n${contextList.join('\n') || rawText || rawPrompt}`;
      } else if (mode === 'draft') {
        instruction = `Tu es l’Assistant IA MasoloApp. Rédige un message prêt à envoyer avec un ton ${tone} selon la consigne de l’utilisateur.`;
        content = rawPrompt || rawText;
      } else if (contextList.length > 0) {
        content = `Contexte de la discussion active :\n${contextList.join('\n')}\n\nDemande de l'utilisateur :\n${rawPrompt || rawText}`;
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: content,
        config: {
          systemInstruction: instruction,
        },
      });

      const resultText = (response.text ?? '').trim();
      if (!resultText) {
        throw new Error('EMPTY_ASSIST_RESPONSE');
      }

      res.json({ result: resultText });
    } catch (err) {
      const status = extractUpstreamStatus(err);
      console.error('AI Assist error:', err instanceof Error ? err.message : 'Unknown error');
      if (status === 400 || status === 403) {
        res.status(status).json({
          error: 'Clé API Gemini invalide ou non autorisée. Vérifiez Settings > Secrets.',
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({ error: 'Limite de requêtes atteinte. Réessayez dans quelques instants.' });
        return;
      }
      res.status(502).json({ error: 'L’Assistant IA n’a pas pu répondre pour le moment.' });
    }
  });

  app.post('/api/ai/transcribe', async (req: Request, res: Response) => {
    const userId = authenticateAiUser(req, res);
    if (!userId) return;

    const body = req.body as {
      audioDataUrl?: unknown;
      audioUrl?: unknown;
      messageId?: unknown;
    } | undefined;

    let base64Audio = '';
    let mimeType = 'audio/webm';

    if (typeof body?.audioDataUrl === 'string' && body.audioDataUrl.trim()) {
      const match = /^data:(audio\/[a-zA-Z0-9.+-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=]+)$/.exec(
        body.audioDataUrl.trim()
      );
      if (!match) {
        res.status(400).json({ error: 'Format audio invalide pour la transcription.' });
        return;
      }
      mimeType = match[1].toLowerCase();
      base64Audio = match[2];
    } else if (typeof body?.audioUrl === 'string' && body.audioUrl.startsWith('/api/v1/media/')) {
      const mediaId = body.audioUrl.replace('/api/v1/media/', '').trim();
      const mediaRow = db
        .prepare('SELECT mime_type, data_base64 FROM media_files WHERE id = ?')
        .get(mediaId) as { mime_type: string; data_base64: string } | undefined;
      if (!mediaRow) {
        res.status(404).json({ error: 'Fichier audio introuvable.' });
        return;
      }
      mimeType = mediaRow.mime_type;
      base64Audio = mediaRow.data_base64;
    } else {
      res.status(400).json({ error: 'Aucun enregistrement audio fourni pour la transcription.' });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Transcription indisponible : clé API Gemini non configurée dans les secrets.',
      });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: [
          {
            inlineData: {
              mimeType,
              data: base64Audio,
            },
          },
          'Transcribe this voice message accurately in its original language without adding extra commentary.',
        ],
      });

      const transcription = (response.text ?? '').trim();
      if (!transcription) {
        throw new Error('EMPTY_TRANSCRIPTION');
      }

      if (typeof body?.messageId === 'string' && body.messageId.trim()) {
        const msg = db
          .prepare(
            `SELECT m.id, m.attachment_json FROM messages m
             JOIN conversation_members cm ON cm.conversation_id = m.conversation_id
             WHERE m.id = ? AND cm.user_id = ?`
          )
          .get(body.messageId.trim(), userId) as
          | { id: string; attachment_json: string | null }
          | undefined;
        if (msg) {
          const att = msg.attachment_json ? JSON.parse(msg.attachment_json) : {};
          db.prepare('UPDATE messages SET attachment_json = ? WHERE id = ?').run(
            JSON.stringify({ ...att, transcription }),
            msg.id
          );
        }
      }

      res.json({ transcription });
    } catch (err) {
      const status = extractUpstreamStatus(err);
      console.error('Transcription error:', err instanceof Error ? err.message : 'Unknown error');
      if (status === 400 || status === 403) {
        res.status(status).json({
          error: 'Clé API Gemini invalide ou non autorisée. Vérifiez Settings > Secrets.',
        });
        return;
      }
      res.status(502).json({ error: 'La transcription audio a échoué temporairement.' });
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Point d’accès API introuvable.' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  }

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      return next(err);
    }
    const message = err instanceof Error ? err.message : 'Erreur interne du serveur.';
    console.error('Unhandled Express error:', req.method, req.originalUrl, message);
    const isApi = req.originalUrl.startsWith('/api');
    res.status(500).json({
      error: isApi
        ? 'Erreur interne du serveur lors du traitement de la demande. Veuillez réessayer.'
        : 'Erreur interne du serveur.',
    });
  });

  const port = Number(process.env.PORT) || 3000;
  const server = http.createServer(app);
  server.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '').split('?')[0];
    if (pathname === '/ws') {
      hub.handleUpgrade(req, socket, head);
    }
  });

  server.listen(port, '0.0.0.0', () => {
    console.log(`MasoloApp server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
