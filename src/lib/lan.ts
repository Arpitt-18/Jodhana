/**
 * LAN transport.
 *
 * The Android app - or scripts/lan-server.mjs on a laptop - serves this site
 * plus a tiny event relay on the local network. Everything the game needs is
 * one ordered list of events per room, so the whole protocol is two calls:
 *
 *   GET  /api/rooms/{code}/events          -> { events: GameEvent[] }
 *   POST /api/rooms/{code}/events          -> append one event
 *
 * No login: a device picks a random id once and keeps it in localStorage.
 */
import type { GameEvent, GameEventType } from './game-events';
import type { GameRepository } from './game-repository';

export interface LanInfo {
  ok: boolean;
  /** the host's LAN address, so others can type it in */
  url?: string;
}

/** Is this page being served by a LAN server? */
export async function lanInfo(): Promise<LanInfo | null> {
  try {
    const res = await fetch('/api/ping', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as LanInfo;
    return data?.ok ? data : null;
  } catch {
    return null;
  }
}

const UID_KEY = 'jodhana:lan-uid';

/** A stable id for this device on this network. No account, no login. */
export function lanUid(): string {
  let uid = '';
  try {
    uid = localStorage.getItem(UID_KEY) ?? '';
  } catch {
    /* private mode */
  }
  if (!uid) {
    uid = `lan-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-3)}`;
    try {
      localStorage.setItem(UID_KEY, uid);
    } catch {
      /* private mode - the id just won't persist */
    }
  }
  return uid;
}

export async function lanRoomExists(code: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/rooms/${code}`, { cache: 'no-store' });
    if (!res.ok) return false;
    const data = (await res.json()) as { exists?: boolean };
    return Boolean(data?.exists);
  } catch {
    return false;
  }
}

export function createLanRepository(gameId: string, actorUid: string): GameRepository {
  const seqKey = `jodhana:lan:${gameId}:${actorUid}:seq`;
  let onEvents: ((events: GameEvent[]) => void) | null = null;
  let onStatus: ((status: 'offline' | 'syncing' | 'synced') => void) | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let lastSeen = '';

  const readSeq = (): number => {
    try {
      return Number(localStorage.getItem(seqKey) ?? '0');
    } catch {
      return 0;
    }
  };

  async function pull(): Promise<void> {
    if (!onEvents) return;
    try {
      const res = await fetch(`/api/rooms/${gameId}/events`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { events: GameEvent[] };
      const events = data.events ?? [];
      const text = JSON.stringify(events);
      onStatus?.('synced');
      if (text === lastSeen) return;
      lastSeen = text;
      onEvents(events);
    } catch {
      onStatus?.('offline');
    }
  }

  return {
    async append(type: GameEventType, payload: Record<string, unknown>): Promise<void> {
      const clientSeq = readSeq() + 1;
      try {
        localStorage.setItem(seqKey, String(clientSeq));
      } catch {
        /* private mode */
      }
      const res = await fetch(`/api/rooms/${gameId}/events`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type, payload, actorUid, clientSeq })
      });
      if (!res.ok) throw new Error(`LAN सर्वर ने लिखने से मना कर दिया (${res.status})`);
      await pull();
    },

    subscribe(onEvents_, onError, onStatus_) {
      onEvents = onEvents_;
      onStatus = onStatus_ ?? null;
      if (timer) clearInterval(timer);
      void pull();
      timer = setInterval(() => void pull(), 600);
      return () => {
        if (timer) {
          clearInterval(timer);
          timer = null;
        }
        onEvents = null;
      };
    },

    async disconnect() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      onStatus?.('offline');
    },

    async reconnect() {
      if (!timer && onEvents) {
        timer = setInterval(() => void pull(), 600);
        void pull();
      }
    }
  };
}
