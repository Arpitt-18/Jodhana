/**
 * जोधाणा - बहु-खिलाड़ी (3-4 player) market engine.
 *
 * Pure and deterministic: every client reduces the same event list to the same
 * state. The deck is shuffled from a seed derived from the game id, so no
 * randomness is ever stored - only the events.
 */
/**
 * The six goods are defined here, not borrowed from the classic game's rule
 * module: the bazaar is its own game with its own economy.
 */
export const GOODS = ['diamond', 'gold', 'silver', 'cloth', 'spice', 'leather'] as const;
export type Good = (typeof GOODS)[number];

export type MultiKind = Good | 'ghee';

export interface MultiCard {
  id: string;
  kind: MultiKind;
}

export interface MultiPlayer {
  uid: string;
  name: string;
  coins: number;
  pots: number;
  hand: MultiCard[];
}

export interface TradeOffer {
  id: string;
  fromUid: string;
  toUid: string;
  giveCards: string[];
  givePots: number;
  /** the kind you want - hands are hidden, so you name a good, not a card */
  wantKind: MultiKind;
  wantPots: number;
}

/** How the game ends: when the deck runs dry, or after a fixed number of rounds. */
export type EndMode = 'deck' | 'rounds';

export interface MultiState {
  gameId: string;
  started: boolean;
  finished: boolean;
  endMode: EndMode;
  maxRounds: number;
  capacity: number;
  refillTo: number;
  players: MultiPlayer[];
  bazaar: MultiCard[];
  deck: MultiCard[];
  round: number;
  turnOrder: string[];
  turnIndex: number;
  offer: TradeOffer | null;
  winnerUid: string | null;
  log: string[];
}

/** भाव (cheap) and महँगा (dear) price for each good. */
export const PRICES: Record<MultiKind, [number, number]> = {
  leather: [2, 6],    // नमकीन
  cloth: [4, 10],     // बंधेज
  spice: [4, 10],     // मिर्ची
  gold: [8, 14],      // चाँदी
  diamond: [10, 16],  // सोना
  silver: [8, 18]     // छित्तर
};

/** Deck composition: 43 goods + 9 pots. */
export const CARD_COUNTS: Record<MultiKind, number> = {
  leather: 10,
  cloth: 8,
  spice: 8,
  gold: 6,
  silver: 6,
  diamond: 5,
  ghee: 9
};

export const GOOD_ORDER: readonly Good[] = GOODS;

/** Per player-count setup. */
export const SETUP: Record<
  number,
  { coins: number; potsEach: number; initial: number; refillTo: number; cap: number; handEach: number }
> = {
  2: { coins: 36, potsEach: 4, initial: 5, refillTo: 10, cap: 10, handEach: 2 },
  3: { coins: 24, potsEach: 3, initial: 5, refillTo: 10, cap: 10, handEach: 2 },
  4: { coins: 18, potsEach: 2, initial: 5, refillTo: 10, cap: 10, handEach: 2 }
};

/** Three copies in the bazaar make a good cheap, for every good. */
export function cheapThreshold(_kind: MultiKind): number {
  return 3;
}

export const POT_BONUS = 10;

// ---------------------------------------------------------------- determinism
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedFrom(gameId: string): number {
  let h = 2166136261;
  for (let i = 0; i < gameId.length; i += 1) {
    h ^= gameId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function buildDeck(gameId: string): MultiCard[] {
  const deck: MultiCard[] = [];
  for (const kind of Object.keys(CARD_COUNTS) as MultiKind[]) {
    for (let i = 0; i < CARD_COUNTS[kind]; i += 1) {
      deck.push({ id: `${kind}-${i + 1}`, kind });
    }
  }
  const rand = mulberry32(seedFrom(gameId));
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

// ------------------------------------------------------------------- helpers
export const isGood = (kind: MultiKind): kind is Good => kind !== 'ghee';

export function countInBazaar(state: MultiState, kind: MultiKind): number {
  return state.bazaar.filter((card) => card.kind === kind).length;
}

/** Index 0 = भाव (cheap), 1 = महँगा (dear). */
export function priceTier(state: MultiState, kind: MultiKind): 0 | 1 {
  if (kind === 'ghee') return 1;
  return countInBazaar(state, kind) >= cheapThreshold(kind) ? 0 : 1;
}

export function priceOf(state: MultiState, kind: MultiKind): number {
  if (kind === 'ghee') return 0;
  return PRICES[kind][priceTier(state, kind)];
}

export function playerOf(state: MultiState, uid: string): MultiPlayer | undefined {
  return state.players.find((player) => player.uid === uid);
}

export function goodsCount(player: MultiPlayer): number {
  return player.hand.length;
}

export function currentUid(state: MultiState): string | null {
  if (!state.started || state.finished) return null;
  return state.turnOrder[state.turnIndex] ?? null;
}

export function potMajorityUid(state: MultiState): string | null {
  const sorted = [...state.players].sort((a, b) => b.pots - a.pots);
  if (sorted.length < 2) return null;
  if (sorted[0].pots === sorted[1].pots) return null;
  return sorted[0].uid;
}

/** What the goods still in hand are worth at today's prices. */
export function handValue(state: MultiState, uid: string): number {
  const player = playerOf(state, uid);
  if (!player) return 0;
  return player.hand.reduce((sum, card) => sum + priceOf(state, card.kind), 0);
}

/** Final score: coins + the market value of unsold goods + the pot majority. */
export function scoreOf(state: MultiState, uid: string): number {
  const player = playerOf(state, uid);
  if (!player) return 0;
  return (
    player.coins +
    handValue(state, uid) +
    (potMajorityUid(state) === uid ? POT_BONUS : 0)
  );
}

/** Turn order for a round: fewest goods cards first, then fewest coins. */
function orderForRound(players: MultiPlayer[], seats: string[]): string[] {
  return [...players]
    .sort((a, b) => {
      const cards = goodsCount(a) - goodsCount(b);
      if (cards !== 0) return cards;
      const coins = a.coins - b.coins;
      if (coins !== 0) return coins;
      return seats.indexOf(a.uid) - seats.indexOf(b.uid);
    })
    .map((player) => player.uid);
}

function finish(state: MultiState): void {
  state.finished = true;
  const best = [...state.players].sort((a, b) => scoreOf(state, b.uid) - scoreOf(state, a.uid));
  state.winnerUid = best[0]?.uid ?? null;
}

function refillBazaar(state: MultiState): void {
  while (state.bazaar.length < state.refillTo && state.deck.length > 0) {
    state.bazaar.push(state.deck.shift()!);
  }
  if (
    state.endMode === 'deck' &&
    state.bazaar.length < state.refillTo &&
    state.deck.length === 0
  ) {
    finish(state);
  }
}

function advanceTurn(state: MultiState): void {
  state.turnIndex += 1;
  if (state.turnIndex >= state.turnOrder.length) {
    const hitRoundLimit =
      state.endMode === 'rounds' ? state.round >= state.maxRounds : state.round >= 40;
    if (hitRoundLimit) {
      finish(state);
      return;
    }
    state.round += 1;
    refillBazaar(state);
    if (!state.finished) {
      state.turnOrder = orderForRound(state.players, state.players.map((p) => p.uid));
      state.turnIndex = 0;
    }
  }
}

// ------------------------------------------------------------------- actions
export function canBuy(state: MultiState, uid: string, cardIds: string[]): boolean {
  if (currentUid(state) !== uid) return false;
  if (cardIds.length === 0) return false;
  const player = playerOf(state, uid);
  if (!player) return false;
  const cards = cardIds.map((id) => state.bazaar.find((entry) => entry.id === id));
  if (cards.some((card) => !card)) return false;
  // every card is priced as it stands *before* the purchase
  const total = cards.reduce((sum, card) => sum + priceOf(state, card!.kind), 0);
  return player.coins >= total;
}

/** Buy one or more cards in a single action, all at their pre-purchase price. */
export function buy(state: MultiState, uid: string, cardIds: string[]): MultiState {
  if (!canBuy(state, uid, cardIds)) return state;
  const next = clone(state);
  const player = playerOf(next, uid)!;
  const cards = cardIds.map((id) => next.bazaar.find((entry) => entry.id === id)!);
  const total = cards.reduce((sum, card) => sum + priceOf(next, card.kind), 0);
  player.coins -= total;
  next.bazaar = next.bazaar.filter((card) => !cardIds.includes(card.id));
  player.hand.push(...cards);
  next.log.push(`${player.name} ने ${cards.length} कार्ड खरीदे · ${total} सिक्के`);
  advanceTurn(next);
  return next;
}

export function canSell(state: MultiState, uid: string, kind: MultiKind, cardIds: string[]): boolean {
  if (currentUid(state) !== uid) return false;
  if (kind === 'ghee') return false;
  if (cardIds.length === 0) return false;
  const player = playerOf(state, uid);
  if (!player) return false;
  const owned = new Set(player.hand.filter((card) => card.kind === kind).map((card) => card.id));
  return cardIds.every((id) => owned.has(id));
}

export function sell(
  state: MultiState,
  uid: string,
  kind: MultiKind,
  cardIds: string[]
): MultiState {
  if (!canSell(state, uid, kind, cardIds)) return state;
  const next = clone(state);
  const player = playerOf(next, uid)!;
  const sold = player.hand.filter((card) => cardIds.includes(card.id));
  player.hand = player.hand.filter((card) => !cardIds.includes(card.id));
  // price is read *before* the cards land, so you are paid what the card showed
  const unit = priceOf(next, kind);
  next.bazaar.push(...sold);
  // every card pays the post-sale unit price, minus the dalal's one-coin cut
  const gross = unit * sold.length;
  // namkeen is sold in the open market, no broker needed
  const fee = kind === 'leather' ? 0 : 2;
  const received = Math.max(1, gross - fee);
  player.coins += received;
  next.log.push(
    `${player.name} ने ${sold.length} ${kind} बेचे · ${gross} में से ${fee} दलाल का हिस्सा · ${received} सिक्के`
  );
  advanceTurn(next);
  return next;
}

export function canOffer(state: MultiState, uid: string): boolean {
  return currentUid(state) === uid && state.offer === null && !state.finished;
}

export function offerTrade(
  state: MultiState,
  uid: string,
  toUid: string,
  giveCards: string[],
  givePots: number,
  wantKind: MultiKind,
  wantPots: number
): MultiState {
  if (!canOffer(state, uid)) return state;
  const from = playerOf(state, uid);
  const to = playerOf(state, toUid);
  if (!from || !to || uid === toUid) return state;
  const owns = new Set(from.hand.map((card) => card.id));
  if (!giveCards.every((id) => owns.has(id))) return state;
  if (from.pots < givePots || to.pots < wantPots) return state;
  const next = clone(state);
  next.offer = {
    id: `offer-${next.round}-${next.turnIndex}-${uid}`,
    fromUid: uid,
    toUid,
    giveCards,
    givePots,
    wantKind,
    wantPots
  };
  next.log.push(`${from.name} ने ${to.name} को सौदा भेजा`);
  return next;
}

export function acceptTrade(state: MultiState, uid: string): MultiState {
  const offer = state.offer;
  if (!offer || offer.toUid !== uid) return state;
  const next = clone(state);
  const from = playerOf(next, offer.fromUid)!;
  const to = playerOf(next, offer.toUid)!;
  const received = to.hand.filter((card) => card.kind === offer.wantKind).slice(0, 1);
  if (received.length === 0) {
    next.offer = null;
    next.log.push('सौदा नहीं हो सका - मनचाहा माल मौजूद नहीं');
    return next;
  }
  const given = from.hand.filter((card) => offer.giveCards.includes(card.id));
  from.hand = from.hand.filter((card) => !offer.giveCards.includes(card.id));
  to.hand = to.hand.filter((card) => card.id !== received[0].id);
  from.hand.push(...received);
  to.hand.push(...given);
  from.pots -= offer.givePots;
  to.pots += offer.givePots;
  to.pots -= offer.wantPots;
  from.pots += offer.wantPots;
  next.offer = null;
  next.log.push(`${from.name} और ${to.name} का सौदा पूरा हुआ`);
  advanceTurn(next);
  return next;
}

export function declineTrade(state: MultiState, uid: string): MultiState {
  if (!state.offer || state.offer.toUid !== uid) return state;
  const next = clone(state);
  next.log.push('सौदा ठुकराया गया');
  next.offer = null;
  advanceTurn(next);
  return next;
}

// --------------------------------------------------------------------- setup
export function createGame(
  gameId: string,
  seats: { uid: string; name: string }[],
  options: { endMode?: EndMode; rounds?: number } = {}
): MultiState {
  const setup = SETUP[seats.length] ?? SETUP[3];
  const deck = buildDeck(gameId);
  const players: MultiPlayer[] = seats.map((seat) => ({
    uid: seat.uid,
    name: seat.name,
    coins: setup.coins,
    pots: 0,
    hand: []
  }));
  // deal pots
  for (const player of players) {
    let taken = 0;
    for (let i = 0; i < deck.length && taken < setup.potsEach; i += 1) {
      if (deck[i].kind === 'ghee') {
        deck.splice(i, 1);
        player.pots += 1;
        taken += 1;
        i -= 1;
      }
    }
  }
  // deal three goods to each player before the bazaar is laid out
  for (const player of players) {
    let dealt = 0;
    for (let i = 0; i < deck.length && dealt < setup.handEach; i += 1) {
      if (deck[i].kind !== 'ghee') {
        player.hand.push(deck.splice(i, 1)[0]);
        dealt += 1;
        i -= 1;
      }
    }
  }

  const bazaar = deck.splice(0, setup.initial);
  const state: MultiState = {
    gameId,
    started: true,
    finished: false,
    endMode: options.endMode ?? 'deck',
    maxRounds: options.rounds ?? 12,
    capacity: setup.cap,
    refillTo: setup.refillTo,
    players,
    bazaar,
    deck,
    round: 1,
    turnOrder: [],
    turnIndex: 0,
    offer: null,
    winnerUid: null,
    log: []
  };
  state.turnOrder = orderForRound(state.players, seats.map((seat) => seat.uid));
  return state;
}

function clone(state: MultiState): MultiState {
  return {
    ...state,
    players: state.players.map((player) => ({ ...player, hand: [...player.hand] })),
    bazaar: [...state.bazaar],
    deck: [...state.deck],
    turnOrder: [...state.turnOrder],
    offer: state.offer ? { ...state.offer } : null,
    log: [...state.log]
  };
}

// ------------------------------------------------------------- event reducer
export interface MultiEvent {
  type: string;
  payload: Record<string, unknown>;
  actorUid: string;
}

export interface MultiLobby {
  gameId: string;
  hostUid: string | null;
  seats: { uid: string; name: string }[];
  started: boolean;
  state: MultiState | null;
}

/**
 * Fold the room's event stream into the current game state.
 * Illegal or out-of-turn events are simply ignored by the engine helpers.
 */
export function reduceMulti(gameId: string, events: MultiEvent[]): MultiLobby {
  const seats: { uid: string; name: string }[] = [];
  let hostUid: string | null = null;
  let state: MultiState | null = null;

  const addSeat = (uid: string, name: unknown) => {
    if (!seats.some((seat) => seat.uid === uid)) {
      seats.push({ uid, name: String(name ?? 'खिलाड़ी') });
    }
  };

  for (const event of events) {
    switch (event.type) {
      case 'multi/created':
        hostUid = event.actorUid;
        addSeat(event.actorUid, event.payload.name);
        break;
      case 'multi/joined':
        addSeat(event.actorUid, event.payload.name);
        break;
      case 'multi/started':
        if (!state && seats.length >= 2 && seats.length <= 4) {
          const endMode = event.payload.endMode === 'rounds' ? 'rounds' : 'deck';
          const rounds = Number(event.payload.rounds ?? 12);
          state = createGame(gameId, seats, { endMode, rounds });
        }
        break;
      case 'multi/bought': {
        if (!state) break;
        const ids = Array.isArray(event.payload.cardIds)
          ? (event.payload.cardIds as string[])
          : event.payload.cardId
            ? [String(event.payload.cardId)]
            : [];
        state = buy(state, event.actorUid, ids);
        break;
      }
      case 'multi/sold':
        if (state) {
          state = sell(
            state,
            event.actorUid,
            event.payload.kind as MultiKind,
            (event.payload.cardIds as string[]) ?? []
          );
        }
        break;
      case 'multi/offered':
        if (state) {
          state = offerTrade(
            state,
            event.actorUid,
            String(event.payload.toUid),
            (event.payload.giveCards as string[]) ?? [],
            Number(event.payload.givePots ?? 0),
            event.payload.wantKind as MultiKind,
            Number(event.payload.wantPots ?? 0)
          );
        }
        break;
      case 'multi/accepted':
        if (state) state = acceptTrade(state, event.actorUid);
        break;
      case 'multi/declined':
        if (state) state = declineTrade(state, event.actorUid);
        break;
      default:
        break;
    }
  }

  return { gameId, hostUid, seats, started: Boolean(state), state };
}
