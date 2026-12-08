import type { Message } from './chatLogic';

export interface OutboxMessageItem {
  localId: string;
  conversationId: string;
  payload: {
    text: string;
    kind?: Message['kind'];
    replyTo?: Message['replyTo'];
    attachment?: Message['attachment'];
    poll?: Message['poll'];
  };
  createdAt: number;
  attempts: number;
  lastError?: string;
}

const OUTBOX_STORAGE_PREFIX = 'masolo_outbox_v1:';
const DRAFT_STORAGE_PREFIX = 'masolo_draft_v1:';

export function enqueueOutboxItem(
  queue: OutboxMessageItem[],
  item: OutboxMessageItem
): OutboxMessageItem[] {
  if (queue.some((q) => q.localId === item.localId)) return queue;
  return [...queue, item];
}

export function removeOutboxItem(
  queue: OutboxMessageItem[],
  localId: string
): OutboxMessageItem[] {
  return queue.filter((q) => q.localId !== localId);
}

export function markOutboxFailed(
  queue: OutboxMessageItem[],
  localId: string,
  errorMessage: string
): OutboxMessageItem[] {
  return queue.map((q) =>
    q.localId === localId
      ? { ...q, attempts: q.attempts + 1, lastError: errorMessage }
      : q
  );
}

export function loadOutboxFromStorage(userId: string): OutboxMessageItem[] {
  if (typeof window === 'undefined' || !userId) return [];
  try {
    const raw = window.localStorage.getItem(`${OUTBOX_STORAGE_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as OutboxMessageItem[]) : [];
  } catch {
    return [];
  }
}

export function saveOutboxToStorage(userId: string, queue: OutboxMessageItem[]): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    if (queue.length === 0) {
      window.localStorage.removeItem(`${OUTBOX_STORAGE_PREFIX}${userId}`);
    } else {
      window.localStorage.setItem(`${OUTBOX_STORAGE_PREFIX}${userId}`, JSON.stringify(queue));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function loadDraftsFromStorage(userId: string): Record<string, string> {
  if (typeof window === 'undefined' || !userId) return {};
  try {
    const raw = window.localStorage.getItem(`${DRAFT_STORAGE_PREFIX}${userId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function saveDraftsToStorage(userId: string, drafts: Record<string, string>): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(`${DRAFT_STORAGE_PREFIX}${userId}`, JSON.stringify(drafts));
  } catch {
    // ignore
  }
}

export async function compressImageDataUrl(
  dataUrl: string,
  options: { maxDimension?: number; quality?: number } = {}
): Promise<string> {
  if (typeof document === 'undefined' || !dataUrl.startsWith('data:image/')) {
    return dataUrl;
  }
  const maxDimension = options.maxDimension ?? 1280;
  const quality = options.quality ?? 0.78;

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve(compressed.length < dataUrl.length ? compressed : dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
