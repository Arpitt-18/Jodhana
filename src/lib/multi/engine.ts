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

  hand: MultiCard[];
}

export interface TradeOffer {
  id: string;
  fromUid: string;
  toUid: string;
  giveCards: string[];
  /** the kind you want - hands are hidden, so you name a good, not a card */
  wantKind: MultiKind;
}

/** The game always ends after a fixed number of rounds. */
export type EndMode = 'rounds';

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
  leather: [3, 6],    // नमकीन
  cloth: [6, 10],     // बंधेज
  spice: [6, 10],     // मिर्ची
  gold: [10, 14],     // चाँदी
  diamond: [12, 16],  // सोना
  silver: [10, 18]    // छित्तर
};

/** Deck composition: 43 goods + 6 ghee. */
export const CARD_COUNTS: Record<MultiKind, number> = {
  leather: 10,
  cloth: 8,
  spice: 8,
  gold: 6,
  silver: 6,
  diamond: 5,
  ghee: 6
};

export const GOOD_ORDER: readonly Good[] = GOODS;

/** Per player-count setup. */
export const SETUP: Record<
  number,
  { coins: number; initial: number; refillTo: number; cap: number; handEach: number }
> = {
  2: { coins: 26, initial: 5, refillTo: 8, cap: 10, handEach: 2 },
  3: { coins: 24, initial: 5, refillTo: 8, cap: 10, handEach: 2 },
  4: { coins: 18, initial: 5, refillTo: 8, cap: 10, handEach: 2 }
};

/**
 * The dalal's cut, scaled to what the good is worth. Namkeen moves through the
 * open market, so it needs no broker at all.
 */
export const DALAL_FEE: Record<MultiKind, number> = {
  leather: 0,   // नमकीन
  cloth: 1,     // बंधेज
  spice: 1,     // मिर्ची
  gold: 1,      // चाँदी
  diamond: 1,   // सोना
  silver: 2,    // छित्तर
  ghee: 0
};

/** Three copies in the bazaar make a good cheap. */
export function cheapThreshold(_kind: MultiKind): number {
  return 3;
}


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

/** A player may hold only one ghee at a time. */
export const MAX_GHEE = 1;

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
  return player.coins + handValue(state, uid);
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
  // the whole bazaar goes back into the deck, gets shuffled, and 8 come out.
  // The shuffle is seeded from the room code and the round, so every browser
  // lands on exactly the same order - Math.random() here would desync clients.
  state.deck.push(...state.bazaar);
  state.bazaar = [];
  const rand = mulberry32(seedFrom(`${state.gameId}:${state.round}`));
  for (let i = state.deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [state.deck[i], state.deck[j]] = [state.deck[j], state.deck[i]];
  }
  state.bazaar = state.deck.splice(0, state.refillTo);
}

function advanceTurn(state: MultiState): void {
  state.turnIndex += 1;
  if (state.turnIndex >= state.turnOrder.length) {
    if (state.round >= state.maxRounds) {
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
  // one ghee per purchase - but you may hold several and spend them in bulk
  const gheeTaken = cards.filter((card) => card!.kind === 'ghee').length;
  if (gheeTaken > MAX_GHEE) return false;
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

/** Spend your ghee on the market: give the pot back, take any one card. */
/** Spend ghee on the market: one pot per card taken. */
export function barterGhee(
  state: MultiState,
  uid: string,
  cardIds: string[]
): MultiState {
  if (currentUid(state) !== uid) return state;
  if (cardIds.length === 0) return state;
  const player = playerOf(state, uid);
  if (!player) return state;

  const ghee = player.hand.filter((card) => card.kind === 'ghee');
  if (ghee.length < cardIds.length) return state;
  const targets = cardIds.map((id) => state.bazaar.find((card) => card.id === id));
  if (targets.some((card) => !card || card.kind === 'ghee')) return state;

  const next = clone(state);
  const me = playerOf(next, uid)!;
  const spent = ghee.slice(0, cardIds.length);
  me.hand = me.hand.filter((card) => !spent.some((pot) => pot.id === card.id));
  me.hand.push(...targets.map((card) => card!));
  next.bazaar = next.bazaar.filter((card) => !cardIds.includes(card.id));
  next.bazaar.push(...spent);
  next.log.push(`${me.name} ने ${spent.length} घी से ${cardIds.length} कार्ड लिए`);
  advanceTurn(next);
  return next;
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
  // price is read before the cards land
  const unit = priceOf(next, kind);
  next.bazaar.push(...sold);
  // namkeen is sold in the open market, no broker needed
  const fee = DALAL_FEE[kind] ?? 0;
  const received = Math.max(1, unit * sold.length - fee);
  player.coins += received;
  next.log.push(
    fee > 0
      ? `${player.name} ने ${sold.length} ${kind} बेचे · ${unit * sold.length} में से ${fee} दलाल का हिस्सा · ${received} सिक्के`
      : `${player.name} ने ${sold.length} ${kind} बेचे · ${received} सिक्के`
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
  wantKind: MultiKind
): MultiState {
  if (!canOffer(state, uid)) return state;
  const from = playerOf(state, uid);
  const to = playerOf(state, toUid);
  if (!from || !to || uid === toUid) return state;
  const owned = from.hand.filter((card) => giveCards.includes(card.id));
  if (owned.length !== giveCards.length) return state;
  // ghee is bartered with the market only, never handed to another player
  if (owned.some((card) => card.kind === 'ghee')) return state;
  const next = clone(state);
  next.offer = {
    id: `offer-${next.round}-${next.turnIndex}-${uid}`,
    fromUid: uid,
    toUid,
    giveCards,
    wantKind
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
  options: { rounds?: number } = {}
): MultiState {
  const setup = SETUP[seats.length] ?? SETUP[3];
  const deck = buildDeck(gameId);
  const players: MultiPlayer[] = seats.map((seat) => ({
    uid: seat.uid,
    name: seat.name,
    coins: setup.coins,

    hand: []
  }));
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
    endMode: 'rounds',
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
          const rounds = Number(event.payload.rounds ?? 12);
          state = createGame(gameId, seats, { rounds });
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
      case 'multi/bartered':
        if (state) {
          const ids = Array.isArray(event.payload.cardIds)
            ? (event.payload.cardIds as string[])
            : [String(event.payload.cardId ?? '')];
          state = barterGhee(state, event.actorUid, ids.filter(Boolean));
        }
        break;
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
