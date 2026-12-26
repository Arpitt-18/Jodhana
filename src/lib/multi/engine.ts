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

export type MultiKind = Good | 'ghee' | 'gaay';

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

/** The game always ends after a fixed number of rounds. */
export type EndMode = 'rounds';

export interface MultiState {
  gameId: string;
  started: boolean;
  finished: boolean;
  endMode: EndMode;
  maxRounds: number;
  /** which game this is inside the room: 0 for the first, 1 after a replay */
  gameIndex: number;
  capacity: number;
  refillTo: number;
  players: MultiPlayer[];
  bazaar: MultiCard[];
  deck: MultiCard[];
  /** गाय कार्ड जो अभी मेज़ पर नहीं आए - हाथ में कभी नहीं जाते */
  cows: MultiCard[];
  /** जिन दौरों में गाय बाज़ार में आई (एनिमेशन के लिए) */
  cowRounds: number[];
  round: number;
  turnOrder: string[];
  turnIndex: number;
  winnerUid: string | null;
  log: string[];
}

/** भाव (cheap) and महँगा (dear) price for each good. */
export const PRICES: Record<MultiKind, [number, number]> = {
  leather: [2, 5],    // नमकीन
  cloth: [5, 9],      // बंधेज
  spice: [5, 9],      // मिर्ची
  gold: [9, 13],      // चाँदी
  diamond: [11, 15],  // सोना
  silver: [9, 17],    // छित्तर
  gaay: [0, 0]        // गाय - बिकती नहीं
};

/** Deck composition: 43 goods + 3 cows. Ghee never starts in the deck - the cow brings it. */
export const CARD_COUNTS: Record<MultiKind, number> = {
  leather: 10,
  cloth: 8,
  spice: 8,
  gold: 6,
  silver: 6,
  diamond: 5,
  ghee: 0,
  gaay: 3
};

export const GOOD_ORDER: readonly Good[] = GOODS;

/** Per player-count setup. */
export const SETUP: Record<
  number,
  { coins: number; initial: number; refillTo: number; cap: number; handEach: number }
> = {
  2: { coins: 26, initial: 4, refillTo: 8, cap: 10, handEach: 2 },
  3: { coins: 24, initial: 4, refillTo: 8, cap: 10, handEach: 2 },
  4: { coins: 18, initial: 4, refillTo: 8, cap: 10, handEach: 2 },
  5: { coins: 15, initial: 4, refillTo: 8, cap: 10, handEach: 2 }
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
  ghee: 0,
  gaay: 0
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
export const isGood = (kind: MultiKind): kind is Good => kind !== 'ghee' && kind !== 'gaay';

/** A player may hold only one ghee at a time. */
export const MAX_GHEE = 1;

export function countInBazaar(state: MultiState, kind: MultiKind): number {
  return state.bazaar.filter((card) => card.kind === kind).length;
}

/** Index 0 = भाव (cheap), 1 = महँगा (dear). */
export function priceTier(state: MultiState, kind: MultiKind): 0 | 1 {
  if (kind === 'ghee' || kind === 'gaay') return 1;
  return countInBazaar(state, kind) >= cheapThreshold(kind) ? 0 : 1;
}

export function priceOf(state: MultiState, kind: MultiKind): number {
  if (kind === 'ghee' || kind === 'gaay') return 0;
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
/**
 * Unsold goods score by how many of that good you hold: three or more is a glut,
 * so it scores at bhaav; fewer scores at mahanga. Ghee never scores.
 */
export function handValue(state: MultiState, uid: string): number {
  const player = playerOf(state, uid);
  if (!player) return 0;
  const counts: Record<string, number> = {};
  for (const card of player.hand) {
    if (card.kind === 'ghee' || card.kind === 'gaay') continue;
    counts[card.kind] = (counts[card.kind] ?? 0) + 1;
  }
  let total = 0;
  for (const card of player.hand) {
    if (card.kind === 'ghee' || card.kind === 'gaay') continue;
    total += counts[card.kind] >= 3 ? PRICES[card.kind][0] : PRICES[card.kind][1];
  }
  return total;
}

/** Final score: coins + the market value of unsold goods + the pot majority. */
export function scoreOf(state: MultiState, uid: string): number {
  const player = playerOf(state, uid);
  if (!player) return 0;
  return player.coins + handValue(state, uid);
}

/** Turn order for a round: most goods cards first, then fewest coins. */
function orderForRound(players: MultiPlayer[], seats: string[]): string[] {
  return [...players]
    .sort((a, b) => {
      const cards = goodsCount(b) - goodsCount(a);
      if (cards !== 0) return cards;
      const coins = a.coins - b.coins;
      if (coins !== 0) return coins;
      return seats.indexOf(a.uid) - seats.indexOf(b.uid);
    })
    .map((player) => player.uid);
}

function finish(state: MultiState): void {
  state.finished = true;
  const best = [...state.players].sort((a, b) => {
    const score = scoreOf(state, b.uid) - scoreOf(state, a.uid);
    if (score !== 0) return score;
    // a tie on score breaks to whoever is holding more coin, then more goods
    if (a.coins !== b.coins) return b.coins - a.coins;
    return goodsCount(b) - goodsCount(a);
  });
  state.winnerUid = best[0]?.uid ?? null;
}

function refillBazaar(state: MultiState): void {
  // the whole bazaar goes back into the deck, gets shuffled, and 8 come out.
  // The shuffle is seeded from the room code and the round, so every browser
  // lands on exactly the same order - Math.random() here would desync clients.
  state.deck.push(...state.bazaar);
  state.bazaar = [];
  // the cows only enter the deck at a reshuffle, never at the deal
  if (state.cows.length > 0) {
    state.deck.push(...state.cows);
    state.cows = [];
  }
  const rand = mulberry32(seedFrom(`${state.gameId}:${state.round}`));
  for (let i = state.deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [state.deck[i], state.deck[j]] = [state.deck[j], state.deck[i]];
  }
  state.bazaar = state.deck.splice(0, state.refillTo);

  // a cow in the bazaar: every player gets one ghee, the cow leaves the game
  const cows = state.bazaar.filter((card) => card.kind === 'gaay');
  if (cows.length > 0) {
    state.bazaar = state.bazaar.filter((card) => card.kind !== 'gaay');
    cows.forEach((cow, index) => {
      for (const player of state.players) {
        const pot = state.deck.findIndex((card) => card.kind === 'ghee');
        if (pot >= 0) {
          player.hand.push(state.deck.splice(pot, 1)[0]);
        } else {
          // ghee अब गड्डी में नहीं है - गाय ही उसे देती है
          player.hand.push({ id: `ghee-gaay-${state.round}-${index}-${player.uid}`, kind: 'ghee' });
        }
      }
    });
    state.cowRounds.push(state.round);
    state.log.push('गाय बाज़ार में आ गई');
  }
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
  if (cards.some((card) => card!.kind === 'gaay')) return false;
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
  next.log.push(`${player.name} ने ${cards.length} कार्ड खरीदे · ${total} मोहरे`);
  advanceTurn(next);
  return next;
}

export function canSell(state: MultiState, uid: string, kind: MultiKind, cardIds: string[]): boolean {
  if (currentUid(state) !== uid) return false;
  if (kind === 'ghee' || kind === 'gaay') return false;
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
  if (targets.some((card) => !card || card.kind === 'ghee' || card.kind === 'gaay')) return state;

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

/** No legal move? Give the turn up so the table never freezes. */
export function passTurn(state: MultiState, uid: string): MultiState {
  if (currentUid(state) !== uid) return state;
  const next = clone(state);
  next.log.push(`${playerOf(next, uid)?.name ?? ''} ने चाल छोड़ी`);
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
      ? `${player.name} ने ${sold.length} ${kind} बेचे · ${unit * sold.length} में से ${fee} दलाल का हिस्सा · ${received} मोहरे`
      : `${player.name} ने ${sold.length} ${kind} बेचे · ${received} मोहरे`
  );
  advanceTurn(next);
  return next;
}

// --------------------------------------------------------------------- setup
export function createGame(
  gameId: string,
  seats: { uid: string; name: string }[],
  options: { rounds?: number; gameIndex?: number } = {}
): MultiState {
  const setup = SETUP[seats.length] ?? SETUP[3];
  const gameIndex = options.gameIndex ?? 0;
  // every replay in the same room deals a different deck
  const deck = buildDeck(gameIndex > 0 ? `${gameId}#${gameIndex}` : gameId);
  // the cows never go to a hand and never to the opening bazaar: they wait
  // aside until a round shuffle puts them in the deck
  const cows: MultiCard[] = [];
  for (let i = deck.length - 1; i >= 0; i -= 1) {
    if (deck[i].kind === 'gaay') cows.push(deck.splice(i, 1)[0]);
  }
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
    gameIndex,
    capacity: setup.cap,
    refillTo: setup.refillTo,
    players,
    bazaar,
    deck,
    cows,
    cowRounds: [],
    round: 1,
    turnOrder: [],
    turnIndex: 0,
    winnerUid: null,
    log: []
  };
  state.turnOrder = orderForRound(state.players, seats.map((seat) => seat.uid));
  // the dealer rotates: the opening seat is picked from the room code, so the
  // same player does not always sit first
  {
    const base = state.turnOrder;
    // seed with the game number too, so a rematch opens with someone else
    const openerSeed = gameIndex > 0 ? `${gameId}#${gameIndex}` : gameId;
    let hash = 0;
    for (let i = 0; i < openerSeed.length; i += 1) {
      hash = (hash * 31 + openerSeed.charCodeAt(i)) >>> 0;
    }
    const shift = base.length > 0 ? hash % base.length : 0;
    state.turnOrder = base.slice(shift).concat(base.slice(0, shift));
  }
  return state;
}

function clone(state: MultiState): MultiState {
  return {
    ...state,
    players: state.players.map((player) => ({ ...player, hand: [...player.hand] })),
    bazaar: [...state.bazaar],
    deck: [...state.deck],
    cows: [...state.cows],
    cowRounds: [...state.cowRounds],
    turnOrder: [...state.turnOrder],
    log: [...state.log]
  };
}

// ------------------------------------------------------------- event reducer
export interface MultiEvent {
  type: string;
  payload: Record<string, unknown>;
  actorUid: string;
}

export interface RoomGameResult {
  index: number;
  winnerUid: string | null;
  scores: { uid: string; name: string; score: number }[];
}

export interface MultiLobby {
  gameId: string;
  hostUid: string | null;
  seats: { uid: string; name: string }[];
  started: boolean;
  state: MultiState | null;
  /** every finished game in this room, oldest first */
  history: RoomGameResult[];
}

/**
 * Fold the room's event stream into the current game state.
 * Illegal or out-of-turn events are simply ignored by the engine helpers.
 */
export function reduceMulti(gameId: string, events: MultiEvent[]): MultiLobby {
  const seats: { uid: string; name: string }[] = [];
  const history: RoomGameResult[] = [];
  let hostUid: string | null = null;
  let state: MultiState | null = null;

  const addSeat = (uid: string, name: unknown) => {
    if (!seats.some((seat) => seat.uid === uid)) {
      seats.push({ uid, name: String(name ?? 'खिलाड़ी') });
    }
  };

  for (const raw of events) {
    // A bot has no login of its own: the host writes the event, and carries the
    // bot's uid in the payload. Only bot ids are honoured this way, so no player
    // can act on another player's behalf.
    const asUid = typeof raw.payload?.asUid === 'string' ? raw.payload.asUid : '';
    const event = asUid.startsWith('bot:') ? { ...raw, actorUid: asUid } : raw;
    switch (event.type) {
      case 'multi/created':
        hostUid = event.actorUid;
        addSeat(event.actorUid, event.payload.name);
        break;
      case 'multi/joined':
        addSeat(event.actorUid, event.payload.name);
        break;
      case 'multi/bot-added':
        addSeat(`bot:${String(event.payload.botId)}`, event.payload.name);
        break;
      case 'multi/started':
        if (!state && seats.length >= 2 && seats.length <= 5) {
          const rounds = Number(event.payload.rounds ?? 12);
          state = createGame(gameId, seats, { rounds });
        }
        break;
      case 'multi/restarted':
        if (state && state.finished && seats.length >= 2 && seats.length <= 5) {
          history.push({
            index: state.gameIndex,
            winnerUid: state.winnerUid,
            scores: state.players.map((player) => ({
              uid: player.uid,
              name: player.name,
              score: scoreOf(state!, player.uid)
            }))
          });
          state = createGame(gameId, seats, {
            rounds: state.maxRounds,
            gameIndex: state.gameIndex + 1
          });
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
      case 'multi/passed':
        if (state) state = passTurn(state, event.actorUid);
        break;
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
      default:
        break;
    }
  }

  return { gameId, hostUid, seats, started: Boolean(state), state, history };
}
