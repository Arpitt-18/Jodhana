/**
 * Anonymous game telemetry.
 *
 * Nothing here identifies a person: a seat carries only the anonymous Firebase
 * uid, and only its first eight characters. Names typed into the lobby are
 * never copied across. One record is written per finished game, by the host,
 * to `telemetry/{gameId}`.
 */
import {
  DALAL_FEE,
  PRICES,
  goodsCount,
  handValue,
  scoreOf,
  type MultiState
} from './multi/engine';

export interface TelemetrySeat {
  seat: number;
  uid: string;
  score: number;
  coins: number;
  hand: number;
  cards: number;
  ghee: number;
}

export interface TelemetryRecord {
  v: 1;
  /** the writer, so the security rule can check it */
  uid: string;
  gameId: string;
  finishedAt: number;
  durationMs: number;
  players: number;
  rounds: number;
  roundReached: number;
  winnerSeat: number;
  margin: number;
  tie: boolean;
  seats: TelemetrySeat[];
  actions: Record<string, number>;
  goods: Record<string, { bought: number; sold: number; bartered: number }>;
  dalalPaid: number;
}

export interface TelemetryCounters {
  actions: Record<string, number>;
  goods: Record<string, { bought: number; sold: number; bartered: number }>;
  dalalPaid: number;
}

export function emptyCounters(): TelemetryCounters {
  return { actions: {}, goods: {}, dalalPaid: 0 };
}

function bump(
  counters: TelemetryCounters,
  kind: string,
  field: 'bought' | 'sold' | 'bartered',
  by = 1
): void {
  const entry = (counters.goods[kind] ??= { bought: 0, sold: 0, bartered: 0 });
  entry[field] += by;
}

/** Fold one event into the counters. Called once per event, never twice. */
export function countEvent(
  counters: TelemetryCounters,
  type: string,
  payload: Record<string, unknown>
): void {
  counters.actions[type] = (counters.actions[type] ?? 0) + 1;

  const kind = typeof payload.kind === 'string' ? payload.kind : null;
  const count = Array.isArray(payload.cardIds) ? payload.cardIds.length : 1;
  const kinds = Array.isArray(payload.kinds) ? (payload.kinds as string[]) : null;

  if (type === 'multi/bought') {
    for (const k of kinds ?? (kind ? [kind] : [])) bump(counters, k, 'bought');
  }

  if (type === 'multi/sold') {
    if (kind) {
      bump(counters, kind, 'sold', count);
      counters.dalalPaid += (DALAL_FEE as Record<string, number>)[kind] ?? 0;
    }
  }

  if (type === 'multi/bartered') {
    bump(counters, 'ghee', 'bartered', count);
    for (const k of kinds ?? []) bump(counters, k, 'bartered');
  }
}

export function buildTelemetry(
  state: MultiState,
  uid: string,
  counters: TelemetryCounters,
  startedAt: number
): TelemetryRecord {
  const seats: TelemetrySeat[] = state.players.map((player, index) => ({
    seat: index,
    uid: player.uid.slice(0, 8),
    score: scoreOf(state, player.uid),
    coins: player.coins,
    hand: handValue(state, player.uid),
    cards: goodsCount(player),
    ghee: player.hand.filter((card) => card.kind === 'ghee').length
  }));

  const ranked = [...seats].sort((a, b) => b.score - a.score);
  const winnerUid = (state.winnerUid ?? '').slice(0, 8);
  const winnerSeat = seats.findIndex((seat) => seat.uid === winnerUid);
  const margin = ranked.length > 1 ? ranked[0].score - ranked[1].score : 0;

  return {
    v: 1,
    uid,
    gameId: state.gameId,
    finishedAt: Date.now(),
    durationMs: startedAt > 0 ? Date.now() - startedAt : 0,
    players: state.players.length,
    rounds: state.maxRounds,
    roundReached: state.round,
    winnerSeat: winnerSeat >= 0 ? winnerSeat : ranked.length > 0 ? ranked[0].seat : -1,
    margin,
    tie: margin === 0,
    seats,
    actions: { ...counters.actions },
    goods: { ...counters.goods },
    dalalPaid: counters.dalalPaid
  };
}

/** A price table, exported so the report script can print what a good was worth. */
export { PRICES };
