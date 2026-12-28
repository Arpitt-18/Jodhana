/**
 * Bots.
 *
 * A bot is a seat in the room with a uid of the form `bot:<id>`. The host's
 * client plays their turns by appending the same events a human would, so the
 * engine needs to know nothing about bots beyond "this seat is not a person".
 */
import {
  canSell,
  isEventKind,
  cheapThreshold,
  countInBazaar,
  currentUid,
  priceOf,
  priceTier,
  playerOf,
  PRICES,
  type MultiCard,
  type MultiKind,
  type MultiState
} from './engine';

export type BotId =
  | 'greedy'
  | 'manipulator'
  | 'hoarder'
  | 'opportunist'
  | 'balanced'
  | 'diversifier';

export const BOTS: { id: BotId; name: string; blurb: string }[] = [
  { id: 'greedy', name: 'लालची सौदागर', blurb: 'तुरंत मुनाफ़ा देखता है' },
  { id: 'manipulator', name: 'भाव बदलने वाला', blurb: 'कीमतें घुमाने के लिए खरीदता है' },
  { id: 'hoarder', name: 'जमाखोर', blurb: 'महँगा माल जमा करता है' },
  { id: 'opportunist', name: 'मौक़ापरस्त', blurb: 'घी और सस्ता माल' },
  { id: 'balanced', name: 'संतुलित सौदागर', blurb: 'आज और कल, दोनों देखता है' },
  { id: 'diversifier', name: 'विविध व्यापारी', blurb: 'हर तरह का माल रखता है' }
];

export const botUid = (id: BotId): string => `bot:${id}`;
export const isBotUid = (uid: string): boolean => uid.startsWith('bot:');
export const botName = (id: BotId): string => BOTS.find((bot) => bot.id === id)?.name ?? 'बॉट';

export interface BotMove {
  type: 'multi/bought' | 'multi/sold' | 'multi/bartered' | 'multi/passed';
  payload: Record<string, unknown>;
}

const byKind = (state: MultiState, uid: string) => {
  const player = playerOf(state, uid);
  const groups = new Map<MultiKind, MultiCard[]>();
  for (const card of player?.hand ?? []) {
    if (!groups.has(card.kind)) groups.set(card.kind, []);
    groups.get(card.kind)!.push(card);
  }
  return groups;
};

const sellMove = (state: MultiState, uid: string, kind: MultiKind, cards: MultiCard[]): BotMove => ({
  type: 'multi/sold',
  payload: { kind, cardIds: cards.map((card) => card.id) }
});

const buyMove = (cards: MultiCard[]): BotMove => ({
  type: 'multi/bought',
  payload: { cardIds: cards.map((card) => card.id), kinds: cards.map((card) => card.kind) }
});

/** Spend one ghee pot on a card from the market. */
const barterMove = (card: MultiCard): BotMove => ({
  type: 'multi/bartered',
  payload: { cardIds: [card.id], kinds: [card.kind] }
});

const gheeInHand = (state: MultiState, uid: string): boolean =>
  (playerOf(state, uid)?.hand ?? []).some((card) => card.kind === 'ghee');

/** The best single card to buy, judged by how far its price sits below its dear price. */
function bestValue(state: MultiState, uid: string): MultiCard | null {
  const player = playerOf(state, uid);
  if (!player) return null;
  const options = state.bazaar
    .filter((card) => card.kind !== 'ghee' && !isEventKind(card.kind) && priceOf(state, card.kind) <= player.coins)
    .map((card) => ({ card, margin: PRICES[card.kind as Exclude<MultiKind, 'ghee'>][1] - priceOf(state, card.kind) }))
    .sort((a, b) => b.margin - a.margin);
  return options[0]?.card ?? null;
}

function dearestAffordable(state: MultiState, uid: string): MultiCard | null {
  const player = playerOf(state, uid);
  if (!player) return null;
  const options = state.bazaar
    .filter((card) => card.kind !== 'ghee' && !isEventKind(card.kind) && priceOf(state, card.kind) <= player.coins)
    .sort((a, b) => priceOf(state, b.kind) - priceOf(state, a.kind));
  return options[0] ?? null;
}

function cheapestAffordable(state: MultiState, uid: string): MultiCard | null {
  const player = playerOf(state, uid);
  if (!player) return null;
  const options = state.bazaar
    .filter((card) => card.kind !== 'ghee' && !isEventKind(card.kind) && priceOf(state, card.kind) <= player.coins)
    .sort((a, b) => priceOf(state, a.kind) - priceOf(state, b.kind));
  return options[0] ?? null;
}

/** A pair or more of a dear good is worth selling. */
function dearPair(state: MultiState, uid: string, minimum = 2): { kind: MultiKind; cards: MultiCard[] } | null {
  for (const [kind, cards] of byKind(state, uid)) {
    if (kind === 'ghee' || cards.length < minimum) continue;
    if (priceTier(state, kind) !== 1) continue;
    if (canSell(state, uid, kind, cards.map((card) => card.id))) return { kind, cards };
  }
  return null;
}

/**
 * What this bot would take with a free pot: the same card it would most like to
 * buy, ignoring coins, because ghee costs nothing.
 */
function barterTarget(state: MultiState, uid: string, id: BotId): MultiCard | null {
  const goods = state.bazaar.filter((card) => card.kind !== 'ghee' && !isEventKind(card.kind));
  if (goods.length === 0) return null;

  if (id === 'diversifier') {
    const counts = new Map<MultiKind, number>();
    for (const card of playerOf(state, uid)?.hand ?? []) {
      counts.set(card.kind, (counts.get(card.kind) ?? 0) + 1);
    }
    return [...goods].sort(
      (a, b) => (counts.get(a.kind) ?? 0) - (counts.get(b.kind) ?? 0) ||
                priceOf(state, b.kind) - priceOf(state, a.kind)
    )[0];
  }

  if (id === 'manipulator') {
    const near = [...goods]
      .map((card) => ({ card, left: cheapThreshold(card.kind) - countInBazaar(state, card.kind) }))
      .filter((entry) => entry.left > 0)
      .sort((a, b) => a.left - b.left);
    if (near[0]) return near[0].card;
  }

  if (id === 'hoarder') {
    return [...goods].sort((a, b) => priceOf(state, b.kind) - priceOf(state, a.kind))[0];
  }

  if (id === 'opportunist') {
    return [...goods].sort((a, b) => priceOf(state, a.kind) - priceOf(state, b.kind))[0];
  }

  return [...goods].sort((a, b) => priceOf(state, b.kind) - priceOf(state, a.kind))[0];
}

/**
 * How often a bot ignores its own plan and does something legal but arbitrary.
 * Bots that play their style perfectly feel mechanical and are far too strong
 * against a table of people; a third of the time they improvise.
 */
const NOISE = 0.3;

/** Any legal move, picked at random. */
function randomLegalMove(state: MultiState, uid: string): BotMove | null {
  const player = playerOf(state, uid);
  if (!player) return null;

  const moves: BotMove[] = [];
  for (const card of state.bazaar) {
    // event cards are never for sale, and a second ghee cannot be bought
    if (isEventKind(card.kind)) continue;
    if (priceOf(state, card.kind) <= player.coins) moves.push(buyMove([card]));
  }
  for (const [kind, cards] of byKind(state, uid)) {
    if (kind === 'ghee') continue;
    if (canSell(state, uid, kind, [cards[0].id])) moves.push(sellMove(state, uid, kind, [cards[0]]));
  }
  if (gheeInHand(state, uid)) {
    for (const card of state.bazaar) {
      if (card.kind !== 'ghee' && !isEventKind(card.kind)) moves.push(barterMove(card));
    }
  }

  if (moves.length === 0) return null;
  return moves[Math.floor(Math.random() * moves.length)];
}

/** One decision for the bot whose turn it is, or a pass when nothing is legal. */
export function botMove(state: MultiState, uid: string): BotMove | null {
  if (currentUid(state) !== uid) return null;
  const id = uid.slice(4) as BotId;
  const player = playerOf(state, uid);
  if (!player) return null;

  if (Math.random() < NOISE) {
    const wild = randomLegalMove(state, uid);
    if (wild) return wild;
  }

  const sell = dearPair(state, uid);
  const hasGhee = gheeInHand(state, uid);
  const marketGhee = state.bazaar.find((card) => card.kind === 'ghee');

  /** Free card on the table and a pot in hand: always worth taking. */
  const maybeBarter = (): BotMove | null => {
    if (!hasGhee) return null;
    const target = barterTarget(state, uid, id);
    return target ? barterMove(target) : null;
  };

  switch (id) {
    case 'greedy': {
      if (sell) return sellMove(state, uid, sell.kind, sell.cards);
      const barter = maybeBarter();
      if (barter) return barter;
      const card = bestValue(state, uid);
      if (card) return buyMove([card]);
      return marketGhee ? buyMove([marketGhee]) : null;
    }

    case 'manipulator': {
      if (sell) return sellMove(state, uid, sell.kind, sell.cards);
      const barter = maybeBarter();
      if (barter) return barter;
      const near = state.bazaar
        .filter((card) => card.kind !== 'ghee' && !isEventKind(card.kind))
        .map((card) => ({ card, left: cheapThreshold(card.kind) - countInBazaar(state, card.kind) }))
        .filter((entry) => entry.left > 0 && priceOf(state, entry.card.kind) <= player.coins)
        .sort((a, b) => a.left - b.left)[0];
      if (near) return buyMove([near.card]);
      const fallback = bestValue(state, uid);
      if (fallback) return buyMove([fallback]);
      return marketGhee ? buyMove([marketGhee]) : null;
    }

    case 'hoarder': {
      const card = dearestAffordable(state, uid);
      if (card) return buyMove([card]);
      const barter = maybeBarter();
      if (barter) return barter;
      if (sell) return sellMove(state, uid, sell.kind, sell.cards);
      return marketGhee ? buyMove([marketGhee]) : null;
    }

    case 'opportunist': {
      if (marketGhee && !hasGhee) return buyMove([marketGhee]);
      const barter = maybeBarter();
      if (barter) return barter;
      const card = cheapestAffordable(state, uid);
      if (card) return buyMove([card]);
      if (sell) return sellMove(state, uid, sell.kind, sell.cards);
      return null;
    }

    case 'balanced': {
      if (sell && player.hand.length >= 4) return sellMove(state, uid, sell.kind, sell.cards);
      const barter = maybeBarter();
      if (barter) return barter;
      const card = bestValue(state, uid);
      if (card) return buyMove([card]);
      if (sell) return sellMove(state, uid, sell.kind, sell.cards);
      return marketGhee ? buyMove([marketGhee]) : null;
    }

    case 'diversifier': {
      const barter = maybeBarter();
      if (barter) return barter;
      const counts = new Map<MultiKind, number>();
      for (const card of player.hand) counts.set(card.kind, (counts.get(card.kind) ?? 0) + 1);
      const card = state.bazaar
        .filter((entry) => entry.kind !== 'ghee' && !isEventKind(entry.kind) && priceOf(state, entry.kind) <= player.coins)
        .sort((a, b) => (counts.get(a.kind) ?? 0) - (counts.get(b.kind) ?? 0) ||
                        priceOf(state, a.kind) - priceOf(state, b.kind))[0];
      if (card) return buyMove([card]);
      if (sell) return sellMove(state, uid, sell.kind, sell.cards);
      return marketGhee ? buyMove([marketGhee]) : null;
    }

    default:
      return null;
  }
}
