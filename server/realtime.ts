import type { IncomingMessage } from 'http';
import type { Duplex } from 'stream';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import type { DatabaseSync } from 'node:sqlite';
import { COOKIE_NAME, hashSessionToken, LEGACY_COOKIE_NAME, parseCookies } from './auth.ts';

interface ClientSocket {
  ws: WebSocket;
  userId: string;
  sessionId: string;
}

export class RealtimeHub {
  private wss: WebSocketServer;
  private clientsByUser = new Map<string, Set<ClientSocket>>();
  private clientsBySession = new Map<string, Set<ClientSocket>>();
  private db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
    this.wss = new WebSocketServer({ noServer: true });

    this.wss.on(
      'connection',
      (
        ws: WebSocket,
        _req: IncomingMessage,
        clientMeta: { userId: string; sessionId: string }
      ) => {
        const entry: ClientSocket = {
          ws,
          userId: clientMeta.userId,
          sessionId: clientMeta.sessionId,
        };

        if (!this.clientsByUser.has(entry.userId)) {
          this.clientsByUser.set(entry.userId, new Set());
        }
        this.clientsByUser.get(entry.userId)!.add(entry);

        if (!this.clientsBySession.has(entry.sessionId)) {
          this.clientsBySession.set(entry.sessionId, new Set());
        }
        this.clientsBySession.get(entry.sessionId)!.add(entry);

        const userPrefs = this.db
          .prepare('SELECT privacy_online FROM users WHERE id = ?')
          .get(entry.userId) as { privacy_online?: string } | undefined;

        if (userPrefs?.privacy_online !== 'nobody') {
          this.db
            .prepare("UPDATE users SET last_seen = 'en ligne' WHERE id = ?")
            .run(entry.userId);
        }

        this.sendJson(ws, {
          type: 'connected',
          userId: entry.userId,
          sessionId: entry.sessionId,
        });

        ws.on('message', (raw: RawData) => {
          try {
            const msg = JSON.parse(raw.toString()) as {
              type?: string;
              conversationId?: string;
              callId?: string;
              targetUserId?: string;
              sdp?: unknown;
              candidate?: unknown;
            };

            if (msg.type === 'ping') {
              this.sendJson(ws, { type: 'pong', ts: Date.now() });
              return;
            }

            if (
              (msg.type === 'typing:start' || msg.type === 'typing:stop') &&
              typeof msg.conversationId === 'string'
            ) {
              const memberRow = this.db
                .prepare(
                  'SELECT user_id FROM conversation_members WHERE conversation_id = ? AND user_id = ? AND deleted_for_user = 0'
                )
                .get(msg.conversationId, entry.userId) as { user_id: string } | undefined;
              if (!memberRow) return;

              const others = this.db
                .prepare(
                  'SELECT user_id FROM conversation_members WHERE conversation_id = ? AND user_id != ? AND deleted_for_user = 0'
                )
                .all(msg.conversationId, entry.userId) as Array<{ user_id: string }>;

              for (const row of others) {
                this.broadcastToUser(row.user_id, {
                  type: 'typing',
                  conversationId: msg.conversationId,
                  userId: entry.userId,
                  isTyping: msg.type === 'typing:start',
                });
              }
              return;
            }

            // WebRTC Peer Signaling (offer, answer, ice) restricted to active call participants
            if (
              (msg.type === 'webrtc:offer' ||
                msg.type === 'webrtc:answer' ||
                msg.type === 'webrtc:ice') &&
              typeof msg.callId === 'string'
            ) {
              const callRow = this.db
                .prepare(
                  `SELECT id, caller_id, callee_id, status
                   FROM calls
                   WHERE id = ? AND (caller_id = ? OR callee_id = ?)`
                )
                .get(msg.callId, entry.userId, entry.userId) as
                | { id: string; caller_id: string; callee_id: string; status: string }
                | undefined;

              if (!callRow) return;
              const peerId =
                callRow.caller_id === entry.userId ? callRow.callee_id : callRow.caller_id;

              this.broadcastToUser(peerId, {
                type: msg.type,
                callId: callRow.id,
                fromUserId: entry.userId,
                sdp: msg.sdp,
                candidate: msg.candidate,
              });
            }
          } catch {
            // Ignore malformed client frames
          }
        });

        ws.on('close', () => {
          this.clientsByUser.get(entry.userId)?.delete(entry);
          if (this.clientsByUser.get(entry.userId)?.size === 0) {
            this.clientsByUser.delete(entry.userId);
            const now = new Date();
            const hh = String(now.getHours()).padStart(2, '0');
            const mm = String(now.getMinutes()).padStart(2, '0');
            this.db
              .prepare('UPDATE users SET last_seen = ? WHERE id = ? AND is_system_directory = 0')
              .run(`vu aujourd’hui à ${hh}:${mm}`, entry.userId);
          }
          this.clientsBySession.get(entry.sessionId)?.delete(entry);
          if (this.clientsBySession.get(entry.sessionId)?.size === 0) {
            this.clientsBySession.delete(entry.sessionId);
          }
        });
      }
    );
  }

  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    try {
      const url = new URL(req.url || '/ws', 'http://localhost');
      if (url.pathname !== '/ws') {
        socket.destroy();
        return;
      }

      const queryToken = url.searchParams.get('token')?.trim() ?? '';
      const cookies = parseCookies(req.headers.cookie);
      const token = queryToken || cookies[COOKIE_NAME] || cookies[LEGACY_COOKIE_NAME] || '';
      if (!token) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      const tokenHash = hashSessionToken(token);
      const now = Date.now();
      const session = this.db
        .prepare(
          `SELECT s.id, s.user_id, s.revoked_at, s.expires_at, u.account_status
           FROM sessions s
           JOIN users u ON u.id = s.user_id
           WHERE s.token_hash = ? AND s.revoked_at IS NULL AND (s.expires_at = 0 OR s.expires_at > ?)`
        )
        .get(tokenHash, now) as
        | { id: string; user_id: string; revoked_at: number | null; expires_at: number; account_status: string }
        | undefined;

      if (!session || session.account_status === 'suspended') {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      this.db
        .prepare('UPDATE sessions SET last_active_at = ? WHERE id = ?')
        .run(Date.now(), session.id);

      this.wss.handleUpgrade(req, socket, head, (ws) => {
        (this.wss as unknown as {
          emit(ev: string, ws: WebSocket, req: IncomingMessage, meta: { userId: string; sessionId: string }): void;
        }).emit('connection', ws, req, {
          userId: session.user_id,
          sessionId: session.id,
        });
      });
    } catch {
      socket.destroy();
    }
  }

  private sendJson(ws: WebSocket, payload: unknown): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  isUserOnline(userId: string): boolean {
    const sockets = this.clientsByUser.get(userId);
    return Boolean(sockets && sockets.size > 0);
  }

  broadcastToUser(userId: string, payload: unknown): void {
    const sockets = this.clientsByUser.get(userId);
    if (!sockets) return;
    for (const client of sockets) {
      this.sendJson(client.ws, payload);
    }
  }

  broadcastToUsers(userIds: string[], payload: unknown): void {
    for (const uid of userIds) {
      this.broadcastToUser(uid, payload);
    }
  }

  revokeSession(sessionId: string): void {
    const sockets = this.clientsBySession.get(sessionId);
    if (!sockets) return;
    for (const client of sockets) {
      this.sendJson(client.ws, {
        type: 'session:revoked',
        sessionId,
      });
      try {
        client.ws.close(4001, 'Session revoked remotely');
      } catch {
        // ignore
      }
    }
    this.clientsBySession.delete(sessionId);
  }
}
