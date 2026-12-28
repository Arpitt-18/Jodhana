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

export type MultiKind = Good | 'ghee' | 'lifafa' | 'mela' | 'mandi' | 'chori';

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
  /** event cards not yet in the deck - they never enter a hand */
  eventCards: MultiCard[];
  /** rounds where an event card fired (for animation) */
  eventRounds: number[];
  /** the round a mela fell in: every good sells at bhav that round */
  melaRound: number;
  /** whether this game uses the event cards at all */
  events: boolean;
  /** what each event did, in order - the UI animates from this */
  eventNotes: EventNote[];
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
  lifafa: [0, 0],     // लिफ़ाफ़ा - बिकता नहीं
  mela: [0, 0],       // मेला
  mandi: [0, 0],      // मंदी
  chori: [0, 0]       // चोरी
};

/** Deck composition: 43 goods + 6 ghee + 4 event cards. */
export const CARD_COUNTS: Record<MultiKind, number> = {
  leather: 10,
  cloth: 8,
  spice: 8,
  gold: 6,
  silver: 6,
  diamond: 5,
  ghee: 6,
  lifafa: 1,
  mela: 1,
  mandi: 1,
  chori: 1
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
  lifafa: 0,
  mela: 0,
  mandi: 0,
  chori: 0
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
export const isEventKind = (kind: MultiKind): boolean =>
  kind === 'lifafa' || kind === 'mela' || kind === 'mandi' || kind === 'chori';

export const isGood = (kind: MultiKind): kind is Good =>
  kind !== 'ghee' && !isEventKind(kind);

/** A lifafa in the bazaar gives every player this many coins. */
export const LIFAFA_COINS = 5;

/** One event card that fired: what it did, so the screen can show it. */
export interface EventNote {
  kind: MultiKind;
  round: number;
  /** mandi: the two goods that left the bazaar */
  eaten?: MultiKind[];
  /** chori: who lost their coins */
  robbed?: string[];
}

/** A player may hold only one ghee at a time. */
export const MAX_GHEE = 1;

export function countInBazaar(state: MultiState, kind: MultiKind): number {
  return state.bazaar.filter((card) => card.kind === kind).length;
}

/** Index 0 = भाव (cheap), 1 = महँगा (dear). */
export function priceTier(state: MultiState, kind: MultiKind): 0 | 1 {
  if (kind === 'ghee' || isEventKind(kind)) return 1;
  // a mela in this round: everything sells at bhav
  if (state.melaRound === state.round) return 0;
  return countInBazaar(state, kind) >= cheapThreshold(kind) ? 0 : 1;
}

export function priceOf(state: MultiState, kind: MultiKind): number {
  if (kind === 'ghee' || isEventKind(kind)) return 0;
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
    if (card.kind === 'ghee' || isEventKind(card.kind)) continue;
    counts[card.kind] = (counts[card.kind] ?? 0) + 1;
  }
  let total = 0;
  for (const card of player.hand) {
    if (card.kind === 'ghee' || isEventKind(card.kind)) continue;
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
  // event cards only enter the deck at a reshuffle, never at the deal
  if (state.eventCards.length > 0) {
    state.deck.push(...state.eventCards);
    state.eventCards = [];
  }
  const rand = mulberry32(seedFrom(`${state.gameId}:${state.round}`));
  for (let i = state.deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [state.deck[i], state.deck[j]] = [state.deck[j], state.deck[i]];
  }
  state.bazaar = state.deck.splice(0, state.refillTo);

  // लिफ़ाफ़ा: every player gets 5 coins
  const lifafas = state.bazaar.filter((card) => card.kind === 'lifafa');
  if (lifafas.length > 0) {
    state.bazaar = state.bazaar.filter((card) => card.kind !== 'lifafa');
    for (let i = 0; i < lifafas.length; i += 1) {
      for (const player of state.players) player.coins += LIFAFA_COINS;
      state.eventNotes.push({ kind: 'lifafa', round: state.round });
    }
    state.eventRounds.push(state.round);
    state.log.push('लिफ़ाफ़ा - सबको पाँच मोहरे');
  }

  // मेला: this round every good sells at bhav
  const melas = state.bazaar.filter((card) => card.kind === 'mela');
  if (melas.length > 0) {
    state.bazaar = state.bazaar.filter((card) => card.kind !== 'mela');
    state.melaRound = state.round;
    for (let i = 0; i < melas.length; i += 1) {
      state.eventNotes.push({ kind: 'mela', round: state.round });
    }
    state.eventRounds.push(state.round);
    state.log.push('मेला लगा - सब सस्ता');
  }

  // मंदी: the last two goods of the bazaar go back to the deck
  const mandis = state.bazaar.filter((card) => card.kind === 'mandi');
  if (mandis.length > 0) {
    state.bazaar = state.bazaar.filter((card) => card.kind !== 'mandi');
    for (let m = 0; m < mandis.length; m += 1) {
      const goods = state.bazaar.filter(
        (card) =>
          card.kind !== 'lifafa' && card.kind !== 'mela' && card.kind !== 'mandi' && card.kind !== 'chori'
      );
      const eaten = goods.slice(-2);
      const take = eaten.map((card) => card.id);
      state.bazaar = state.bazaar.filter((card) => !take.includes(card.id));
      state.deck.push(...eaten);
      state.eventNotes.push({ kind: 'mandi', round: state.round, eaten: eaten.map((card) => card.kind) });
    }
    state.eventRounds.push(state.round);
    state.log.push('मंदी - बाज़ार से दो कार्ड हटे');
  }

  // चोरी: anyone holding more than 7 cards loses every coin
  const choris = state.bazaar.filter((card) => card.kind === 'chori');
  if (choris.length > 0) {
    state.bazaar = state.bazaar.filter((card) => card.kind !== 'chori');
    for (let c = 0; c < choris.length; c += 1) {
      const robbed: string[] = [];
      for (const player of state.players) {
        if (player.hand.length > 7) {
          player.coins = 0;
          robbed.push(player.uid);
        }
      }
      state.eventNotes.push({ kind: 'chori', round: state.round, robbed });
    }
    state.eventRounds.push(state.round);
    state.log.push('चोरी - सात से ज़्यादा माल वाले के मोहरे गए');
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
  if (cards.some((card) => card!.kind === 'ghee' ? false : isEventKind(card!.kind))) return false;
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
  if (kind === 'ghee' || isEventKind(kind)) return false;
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
  if (targets.some((card) => !card || card.kind === 'ghee' || isEventKind(card.kind))) return state;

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
  options: { rounds?: number; gameIndex?: number; events?: boolean } = {}
): MultiState {
  const setup = SETUP[seats.length] ?? SETUP[3];
  const gameIndex = options.gameIndex ?? 0;
  const withEvents = options.events !== false;
  // every replay in the same room deals a different deck
  const deck = buildDeck(gameIndex > 0 ? `${gameId}#${gameIndex}` : gameId);
  // event cards never go to a hand and never to the opening bazaar: they wait
  // aside until a round shuffle puts them in the deck
  const eventCards: MultiCard[] = [];
  for (let i = deck.length - 1; i >= 0; i -= 1) {
    if (isEventKind(deck[i].kind)) {
      const card = deck.splice(i, 1)[0];
      // a game without events drops the cards entirely
      if (withEvents) eventCards.push(card);
    }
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
    eventCards,
    eventRounds: [],
    melaRound: 0,
    eventNotes: [],
    events: withEvents,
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
    eventCards: [...state.eventCards],
    eventRounds: [...state.eventRounds],
    eventNotes: [...state.eventNotes],
    melaRound: state.melaRound,
    events: state.events,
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
  /** what the host chose for the next game */
  options: { events: boolean };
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
  const options = { events: true };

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
      case 'multi/option':
        options.events = event.payload.events !== false;
        break;
      case 'multi/left': {
        const index = seats.findIndex((seat) => seat.uid === event.actorUid);
        if (index >= 0 && event.actorUid !== hostUid) seats.splice(index, 1);
        break;
      }
      case 'multi/started':
        if (!state && seats.length >= 2 && seats.length <= 5) {
          const rounds = Number(event.payload.rounds ?? 12);
          const events = event.payload.events === undefined ? options.events : event.payload.events !== false;
          state = createGame(gameId, seats, { rounds, events });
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
            gameIndex: state.gameIndex + 1,
            // the host may have switched the mode at the score screen
            events: options.events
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

  return { gameId, hostUid, seats, started: Boolean(state), state, history, options };
}
