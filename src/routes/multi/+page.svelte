<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/stores';
  import { goto } from '$app/navigation';
  import { assets as assetBase } from '$app/paths';
  import { initializeFirebase } from '$lib/firebase';
  import { createGameRepository, gameRoomExists, roomKind, type GameRepository } from '$lib/game-repository';
  import { generateRoomCode, isRoomCode, normalizeRoomCode } from '$lib/room-code';
  import {
    reduceMulti,
    currentUid,
    priceOf,
    priceTier,
    scoreOf,
    handValue,
    canSell,
    canBuy,
    PRICES,
    DALAL_FEE,
    GOOD_ORDER,
    LIFAFA_COINS,
    type EventNote,
    type MultiCard,
    type MultiKind,
    type MultiLobby
  } from '$lib/multi/engine';
  import { artFile, MODE_NAMES } from '$lib/config';
  import { doc, setDoc } from 'firebase/firestore';
  import { buildTelemetry, countEvent, emptyCounters } from '$lib/telemetry';
  import { BOTS, botMove, botName, botUid, isBotUid, type BotId } from '$lib/multi/bots';
  import { lanInfo, lanUid, lanRoomExists, createLanRepository } from '$lib/lan';
  import { arm, play, playEvent, stopEvent } from '$lib/sound';

  const KIND_NAMES: Record<MultiKind, string> = {
    diamond: 'सोना',
    gold: 'चाँदी',
    silver: 'छित्तर',
    cloth: 'बंधेज',
    spice: 'मिर्ची',
    leather: 'नमकीन',
    ghee: 'घी की बरनी',
    lifafa: 'लिफ़ाफ़ा',
    mela: 'मेला',
    mandi: 'मंदी',
    chori: 'चोरी'
  };

  let status = $state('जुड़ रहे हैं…');
  let uid = $state('');
  let displayName = $state('');
  let gameId = $state('');
  let codeInput = $state('');
  let lobby = $state<MultiLobby | null>(null);
  let busy = $state(false);
  let error = $state('');
  let repository: GameRepository | null = null;

  // LAN mode: the page is being served by the local server (the Android app or
  // scripts/lan-server.mjs), so there is no Firebase at all.
  let lan = $state(false);
  let lanUrl = $state('');

  const ROUNDS = 12;

  // anonymous telemetry: one record per finished game, written by the host
  const seenEvents = new Set<string>();
  let counters = emptyCounters();
  let telemetrySent = false;
  let countedGame = -1;
  let gameStartedAt = 0;
  let firestoreDb: Parameters<typeof createGameRepository>[0] | null = null;

  let lastBotTurn = '';
  let lastBotAt = 0;
  let botDebug = $state({ turn: '—', host: '—', key: '—', sent: 0, error: '' });

  /** Bot ki chaal: naya state aate hi, sirf host ka client. */
  function maybePlayBot(next: MultiLobby) {
    if (eventStage >= 0) return;
    const board = next.state;
    if (!board) { botDebug = { ...botDebug, turn: 'no board' }; return; }
    if (board.finished) { botDebug = { ...botDebug, turn: 'finished' }; return; }
    if (next.hostUid !== uid) { botDebug = { ...botDebug, host: 'not host' }; return; }
    botDebug = { ...botDebug, host: 'host' };
    const turn = currentUid(board);
    botDebug = { ...botDebug, turn: turn ?? 'none' };
    if (!turn || !isBotUid(turn)) return;

    const key = `${board.gameIndex}:${board.round}:${board.turnIndex}:${turn}`;
    botDebug = { ...botDebug, key };

    // the same bot turn is still waiting: give the move a moment to land, then
    // assume the engine would not take it and pass the turn instead
    const retry = lastBotTurn === key;
    if (retry && Date.now() - lastBotAt < 2500) return;
    lastBotTurn = key;
    lastBotAt = Date.now();

    const move = retry ? null : botMove(board, turn);
    setTimeout(() => {
      void (async () => {
        try {
          if (!repository) return;
          await repository.append(move ? move.type : 'multi/passed', {
            ...(move ? move.payload : {}),
            asUid: turn
          });
          botDebug = { ...botDebug, sent: botDebug.sent + 1, error: '' };
        } catch (cause) {
          lastBotTurn = '';
          const message = cause instanceof Error ? cause.message : String(cause);
          botDebug = { ...botDebug, error: message };
          console.error('[bot] append failed', cause);
        }
      })();
    }, 700);
  }

  async function addBot(id: BotId) {
    if (busy || !repository) return;
    busy = true;
    try {
      await repository.append('multi/bot-added', { botId: id, name: botName(id) });
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'बॉट नहीं जुड़ा';
    }
    busy = false;
  }

  const hasMove = $derived.by(() => {
    if (!state || !me || !myTurn) return true;
    const affordable = state.bazaar.some(
      (card) => card.kind !== 'ghee' && priceOf(state, card.kind) <= me.coins
    );
    const sellable = me.hand.some(
      (card) => card.kind !== 'ghee' && canSell(state, uid, card.kind, [card.id])
    );
    const ghee = me.hand.some((card) => card.kind === 'ghee');
    return affordable || sellable || ghee;
  });

  async function passTurnAction() {
    if (busy || !myTurn) return;
    busy = true;
    try {
      await repository!.append('multi/passed', {});
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'चाल नहीं छूटी';
    }
    busy = false;
  }

  function sealsFor(uidOf: string): number {
    const past = (lobby?.history ?? []).filter((game) => game.winnerUid === uidOf).length;
    const now = state?.winnerUid === uidOf ? 1 : 0;
    return past + now;
  }

  function roomTotal(uidOf: string): number {
    const past = (lobby?.history ?? []).reduce(
      (sum, game) => sum + (game.scores.find((score) => score.uid === uidOf)?.score ?? 0),
      0
    );
    return past + (state ? scoreOf(state, uidOf) : 0);
  }

  async function playAgain() {
    if (busy) return;
    busy = true;
    try {
      await repository!.append('multi/restarted', {});
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'नया खेल नहीं बना';
    }
    busy = false;
  }

  async function sendTelemetry(gameId: string, gameState: Parameters<typeof buildTelemetry>[0]) {
    if (telemetrySent || !firestoreDb || !uid) return;
    telemetrySent = true;
    try {
      await setDoc(
        doc(firestoreDb, 'telemetry', `${gameId}-${Date.now()}`),
        buildTelemetry(gameState, uid, counters, gameStartedAt)
      );
    } catch {
      /* telemetry must never break a game */
    }
  }

  // artwork
  const coinImg = `${assetBase}/components/coin.webp`;
  const coinsImg = `${assetBase}/components/coins.webp`;
  const gheeImg = `${assetBase}/components/${artFile('ghee')}.webp`;
  const cardBackImg = `${assetBase}/components/card-back.webp`;
  const cardImg = (kind: MultiKind) => `${assetBase}/components/${artFile(kind)}.webp`;
  const sealImg = `${assetBase}/components/seal.webp`;

  // flip newly arrived cards in
  let seenHand: string[] = [];
  let flipping = $state<string[]>([]);
  $effect(() => {
    const ids = me ? me.hand.map((card) => card.id) : [];
    const added = ids.filter((id) => !seenHand.includes(id));
    seenHand = ids;
    if (added.length === 0) return;
    flipping = [...flipping, ...added];
    const timer = setTimeout(() => {
      flipping = flipping.filter((id) => !added.includes(id));
    }, 900);
    return () => clearTimeout(timer);
  });

  // sell selection
  let selling = $state<string[]>([]);

  // दबाकर रखो = उस तरह के सारे कार्ड चुन लो
  let holdTimer: ReturnType<typeof setTimeout> | null = null;
  let holdFired = false;

  function clearHold() {
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
  }

  function selectAllOfKind(card: MultiCard) {
    const cards = (me?.hand ?? []).filter((entry) => entry.kind === card.kind);
    if (card.kind === 'ghee') {
      if (picked.length > 0 || selling.length > 0) {
        buzz();
        picked = [];
        selling = [];
      }
      gheePicked = cards.map((entry) => entry.id);
      barterTargets = barterTargets.slice(0, gheePicked.length);
      return;
    }
    if (gheePicked.length > 0) {
      buzz();
      return;
    }
    selling = cards.map((entry) => entry.id);
  }

  function startHold(card: MultiCard) {
    if (busy || !myTurn) return;
    holdFired = false;
    clearHold();
    holdTimer = setTimeout(() => {
      holdFired = true;
      holdTimer = null;
      selectAllOfKind(card);
    }, 420);
  }

  // ghee barter: one pot, market only
  const gheeCount = $derived((me?.hand ?? []).filter((card) => card.kind === 'ghee').length);
  const holdsGhee = $derived(gheeCount > 0);

  // ghee barter: pick the pots in your hand, then pick the cards you want
  let gheePicked = $state<string[]>([]);
  let barterTargets = $state<string[]>([]);

  function toggleGhee(cardId: string) {
    if (!myTurn) return;
    // ghee barter is its own move: a buy or sell selection open at the same
    // time is a wrong move, so buzz and drop that selection
    if (!gheePicked.includes(cardId) && (picked.length > 0 || selling.length > 0)) {
      buzz();
      picked = [];
      selling = [];
    }
    gheePicked = gheePicked.includes(cardId)
      ? gheePicked.filter((id) => id !== cardId)
      : [...gheePicked, cardId];
    barterTargets = barterTargets.slice(0, gheePicked.length);
  }

  function toggleBarterTarget(cardId: string) {
    if (gheePicked.length === 0) return;
    if (barterTargets.includes(cardId)) {
      barterTargets = barterTargets.filter((id) => id !== cardId);
      return;
    }
    if (barterTargets.length >= gheePicked.length) {
      // more cards than pots: a wrong move
      buzz();
      return;
    }
    barterTargets = [...barterTargets, cardId];
  }

  const canBarter = $derived(
    gheePicked.length > 0 && barterTargets.length === gheePicked.length
  );

  async function doBarter() {
    if (busy || !myTurn || !canBarter) return;
    busy = true;
    const barterKinds = barterTargets.map(
      (id) => state?.bazaar.find((card) => card.id === id)?.kind ?? 'ghee'
    );
    play('ghee');
    try {
      await repository!.append('multi/bartered', { cardIds: [...barterTargets], kinds: barterKinds });
      gheePicked = [];
      barterTargets = [];
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'घी का व्यापार नहीं हुआ';
    }
    busy = false;
  }

  // round banner + coin delta
  let roundBanner = $state<{ round: number; name: string } | null>(null);
  let coinDelta = $state<{ value: number; key: number } | null>(null);
  let saleNotice = $state<{ net: number; fee: number; key: number } | null>(null);
  let lastSoldKind = $state<MultiKind | null>(null);
  let sellingOut = $state<string[]>([]);
  let lastRound = 0;
  let lastCoins: number | null = null;

  // इवेंट कार्ड का एनिमेशन: -1 बंद, 0..3 चरण
  let eventNote = $state<EventNote | null>(null);
  let eventStage = $state(-1);
  const eventQueue: EventNote[] = [];
  let eventSeen = 0;
  let eventInit = false;
  /** which game the counts above belong to - a rematch starts from zero */
  let eventGame = -1;
  const eventTimers: ReturnType<typeof setTimeout>[] = [];
  let flyX = $state(0);
  let flyY = $state(0);

  /** जहाँ कार्ड उड़कर जाना है उस panel का केंद्र */
  function flyTo(selector: string) {
    const el = document.querySelector(selector);
    if (!el) return;
    const box = el.getBoundingClientRect();
    flyX = box.left + box.width / 2 - window.innerWidth / 2;
    flyY = box.top + box.height / 2 - window.innerHeight / 2;
  }

  /** Panel screen par poora nahi dikh raha to use beech me scroll karke lao. */
  function bringIntoView(selector: string) {
    const el = document.querySelector(selector);
    if (!el) return;
    const box = el.getBoundingClientRect();
    const visible = box.top >= 0 && box.bottom <= window.innerHeight;
    if (visible) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function showEvent(note: EventNote) {
    eventTimers.forEach(clearTimeout);
    eventTimers.length = 0;
    eventNote = note;
    eventStage = 0;
    flyX = 0;
    flyY = 0;
    const at = (ms: number, fn: () => void) => eventTimers.push(setTimeout(fn, ms));

    const done = () => {
      eventStage = -1;
      stopEvent(0);
      if (eventQueue.length > 0) setTimeout(nextEvent, 300);
    };

    // each event card has its own clip; it fades out over the last second
    // the dhol clip is mastered much louder, so it sits lower here
    const EVENT_VOLUME: Record<string, number> = {
      lifafa: 0.22,
      mela: 0.5,
      mandi: 0.5,
      chori: 0.5
    };
    playEvent(
      note.kind as 'lifafa' | 'mela' | 'mandi' | 'chori',
      EVENT_VOLUME[note.kind] ?? 0.5
    );

    if (note.kind === 'lifafa') {
      at(1000, () => (eventStage = 1));
      at(2400, () => (eventStage = 2));
      at(3500, () => (eventStage = 3));
      at(5200, () => stopEvent(1000));
      at(6200, done);
    } else if (note.kind === 'mela') {
      // scroll early so the card flies to where the panel will be
      at(1000, () => { eventStage = 1; bringIntoView('#bhaav-panel'); });
      at(2300, () => { flyTo('#bhaav-panel'); eventStage = 2; });
      at(3300, () => { eventStage = 3; play('card'); });
      at(4800, () => stopEvent(1000));
      at(5800, done);
    } else if (note.kind === 'mandi') {
      at(1000, () => (eventStage = 1));
      at(2300, () => (eventStage = 2));
      at(3500, () => (eventStage = 3));
      at(5000, () => stopEvent(1000));
      at(6000, done);
    } else if (note.kind === 'chori') {
      at(1000, () => { eventStage = 1; bringIntoView('#players-panel'); });
      at(2300, () => { flyTo('#players-panel'); eventStage = 2; });
      at(3400, () => { eventStage = 3; play('card'); });
      at(4800, () => stopEvent(1000));
      at(5800, done);
    }
  }

  /** जो panel अभी हिलना चाहिए */
  /** इवेंट कार्ड का रंग - वही panel के pulse में लगेगा */
  const EVENT_RGB: Record<string, string> = {
    lifafa: '143 231 255',
    mela: '143 255 149',
    mandi: '255 197 124',
    chori: '255 162 157'
  };
  const pulseRgb = $derived(
    eventNote && eventStage >= 2 ? (EVENT_RGB[eventNote.kind] ?? '201 162 39') : '201 162 39'
  );

  const pulsing = $derived(
    eventNote && eventStage >= 2
      ? eventNote.kind === 'mela'
        ? 'bhaav'
        : eventNote.kind === 'chori'
          ? 'players'
          : null
      : null
  );

  // bazaar selection
  let picked = $state<string[]>([]);
  let lastTurn = $state('');


  const state = $derived(lobby?.state ?? null);
  const myTurn = $derived(state ? currentUid(state) === uid : false);
  const me = $derived(state?.players.find((p) => p.uid === uid) ?? null);
  const others = $derived(state?.players.filter((p) => p.uid !== uid) ?? []);
  /** table: खुद सबसे ऊपर, फिर बाकी */
  const tablePlayers = $derived(
    state ? [...state.players].sort((a, b) => (a.uid === uid ? -1 : b.uid === uid ? 1 : 0)) : []
  );
  const seatsNeeded = $derived((lobby?.seats.length ?? 0) < 2);
  const pickTotal = $derived(
    state
      ? picked.reduce((sum, id) => {
          const card = state.bazaar.find((entry) => entry.id === id);
          return sum + (card ? priceOf(state, card.kind) : 0);
        }, 0)
      : 0
  );
  const canAfford = $derived(me ? me.coins >= pickTotal : false);

  // clear the selection whenever the turn moves
  $effect(() => {
    const cur = state ? currentUid(state) : null;
    if ((cur ?? '') !== lastTurn) {
      lastTurn = cur ?? '';
      picked = [];
      selling = [];
    }
  });

  $effect(() => {
    if (!state) return;
    if (lastRound !== 0 && state.round !== lastRound && !state.finished) {
      const cur = currentUid(state);
      const name = state.players.find((player) => player.uid === cur)?.name ?? '';
      roundBanner = { round: state.round, name };
      setTimeout(() => { roundBanner = null; }, 2600);
    }
    lastRound = state.round;
  });

  $effect(() => {
    const notes = state?.eventNotes ?? [];
    if (!state) { eventInit = false; eventSeen = 0; eventGame = -1; return; }
    // a new game in the same room: its notes start from zero again
    if (eventInit && eventGame !== state.gameIndex) {
      eventQueue.length = 0;
      eventInit = false;
    }
    // पेज दोबारा खुला हो तो पुराना इवेंट दोबारा मत दिखाओ
    if (!eventInit) { eventInit = true; eventGame = state.gameIndex; eventSeen = notes.length; return; }
    // the list can only grow within one game; if it ever shrank, re-sync
    if (notes.length < eventSeen) eventSeen = notes.length;
    if (notes.length <= eventSeen) return;
    for (let i = eventSeen; i < notes.length; i += 1) eventQueue.push(notes[i]);
    eventSeen = notes.length;
    if (eventStage < 0) nextEvent();
  });

  /** अगला इवेंट, अगर कतार में है */
  function nextEvent() {
    const next = eventQueue.shift();
    if (next) showEvent(next);
  }

  $effect(() => {
    const coins = me?.coins ?? null;
    if (coins === null) return;
    if (lastCoins !== null && coins !== lastCoins) {
      const diff = coins - lastCoins;
      coinDelta = { value: diff, key: Date.now() };
      if (diff > 0) {
        const fee = lastSoldKind ? (DALAL_FEE[lastSoldKind] ?? 0) : 0;
        if (fee > 0) {
          saleNotice = { net: diff, fee, key: Date.now() };
          setTimeout(() => { saleNotice = null; }, 1800);
        }
      }
      setTimeout(() => { coinDelta = null; }, 1100);
    }
    lastCoins = coins;
  });

  // watchdog: kisi bhi wajah se trigger chhoot jaye to bhi bot chalta rahe
  onMount(() => {
    const wake = () => arm();
    window.addEventListener('pointerdown', wake, { once: true });
    window.addEventListener('keydown', wake, { once: true });
  });

  onMount(() => {
    const timer = setInterval(() => {
      // an event queued but never shown (a lost timer, a rematch, a hidden tab)
      // must not be swallowed: show it as soon as the stage is free
      if (eventQueue.length > 0 && eventStage < 0) nextEvent();
      if (lobby) maybePlayBot(lobby);
    }, 1200);
    return () => clearInterval(timer);
  });

  onMount(async () => {
    try {
      // LAN mode if this page is being served by the local server
      const info = await lanInfo();
      if (info) {
        lan = true;
        lanUrl = info.url ?? '';
      }
      const db = await backend();
      const presetName = $page.url.searchParams.get('name') ?? '';
      if (presetName) displayName = presetName;
      if ($page.url.searchParams.get('new') === '1' && presetName) {
        await createRoom();
        return;
      }
      const requested = $page.url.searchParams.get('gameId') ?? '';
      if (requested && isRoomCode(normalizeRoomCode(requested))) {
        codeInput = normalizeRoomCode(requested);
        gameId = codeInput;
        await attach(codeInput, db);
        if (presetName) {
          await repository!.append('multi/joined', { name: presetName });
        }
      }
      status = '';
    } catch (cause) {
      status = '';
      error = cause instanceof Error ? cause.message : 'खेल से नहीं जुड़ सके';
    }
  });

  /** Firebase when online, or nothing at all in LAN mode. */
  async function backend(): Promise<Parameters<typeof createGameRepository>[0] | null> {
    if (lan) {
      uid = lanUid();
      return null;
    }
    const services = await initializeFirebase();
    uid = services.auth.currentUser?.uid ?? '';
    if (!uid) throw new Error('साइन-इन नहीं हो सका');
    return services.db;
  }

  async function attach(id: string, db: Parameters<typeof createGameRepository>[0] | null) {
    if (!uid) throw new Error('साइन-इन नहीं हो सका');
    repository = lan || !db ? createLanRepository(id, uid) : createGameRepository(db, id, uid);
    firestoreDb = db;
    repository.subscribe(
      (events) => {
        for (const event of events) {
          if (seenEvents.has(event.id)) continue;
          seenEvents.add(event.id);
          countEvent(counters, event.type, event.payload as Record<string, unknown>);
          if (!gameStartedAt && event.type === 'multi/started') gameStartedAt = Date.now();
        }
        lobby = reduceMulti(id, events.map((e) => ({ type: e.type, payload: e.payload, actorUid: e.actorUid })));
        if (lobby) maybePlayBot(lobby);
        // a replay starts a new game: fresh counters, fresh telemetry
        if (lobby.state && lobby.state.gameIndex !== countedGame) {
          countedGame = lobby.state.gameIndex;
          counters = emptyCounters();
          telemetrySent = false;
          gameStartedAt = Date.now();
        }
        if (lobby.state?.finished && lobby.hostUid === uid) {
          void sendTelemetry(id, lobby.state);
        }
      },
      (cause) => { error = cause.message; },
      (next) => { status = next === 'synced' ? '' : next === 'offline' ? 'ऑफ़लाइन' : 'समकालिक…'; }
    );
  }

  async function createRoom() {
    if (!displayName.trim() || busy) return;
    busy = true; error = '';
    try {
      const db = await backend();
      let code = generateRoomCode();
      let tries = 0;
      while (tries < 8 && (lan ? await lanRoomExists(code) : await gameRoomExists(db!, code))) { code = generateRoomCode(); tries += 1; }
      gameId = code;
      await attach(code, db);
      await repository!.append('multi/created', { name: displayName.trim() });
      // ?bot=<id> seedha ek bot ke saath khel shuru karta hai (tutorial se aata hai)
      const wanted = $page.url.searchParams.get('bot');
      if (wanted && BOTS.some((bot) => bot.id === wanted)) {
        const id = wanted as BotId;
        await repository!.append('multi/bot-added', { botId: id, name: botName(id) });
        await repository!.append('multi/started', { rounds: ROUNDS });
      }
    } catch (cause) { error = cause instanceof Error ? cause.message : 'खेल नहीं बना'; }
    busy = false;
  }

  async function joinRoom() {
    const code = normalizeRoomCode(codeInput);
    if (!displayName.trim() || !isRoomCode(code) || busy) return;
    busy = true; error = '';
    try {
      const db = await backend();
      const kind = lan ? ((await lanRoomExists(code)) ? 'bazaar' : 'empty') : await roomKind(db!, code);
      if (kind === 'empty') throw new Error('यह गेम कोड मौजूद नहीं है - कोड जाँचें');
      if (kind === 'classic') {
        busy = false;
        goto(`/?gameId=${code}`);
        return;
      }
      gameId = code;
      await attach(code, db);
      await repository!.append('multi/joined', { name: displayName.trim() });
    } catch (cause) { error = cause instanceof Error ? cause.message : 'खेल में नहीं जुड़ सके'; }
    busy = false;
  }

  async function startGame() {
    if (busy) return;
    busy = true;
    try {
      await repository!.append('multi/started', { rounds: ROUNDS });
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'खेल शुरू नहीं हुआ';
    }
    busy = false;
  }

  async function setEventsMode(withEvents: boolean) {
    if (busy || !repository) return;
    busy = true;
    try {
      await repository.append('multi/option', { events: withEvents });
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'विकल्प नहीं बदला';
    }
    busy = false;
  }

  async function leaveRoom() {
    if (busy || !repository) return;
    busy = true;
    try {
      await repository.append('multi/left', {});
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'कमरा नहीं छूटा';
    }
    busy = false;
    goto('/');
  }

  // wrong move: buzzer + a red wash over the whole screen
  let buzzFlash = $state(0);

  function buzz() {
    play('buzzer');
    buzzFlash += 1;
  }

  function togglePick(id: string) {
    if (!state) return;
    const card = state.bazaar.find((entry) => entry.id === id);
    // one ghee per purchase: a second one is a wrong move, so cancel it
    const holdsGheePick = picked.some(
      (entry) => state.bazaar.find((card) => card.id === entry)?.kind === 'ghee'
    );
    if (card?.kind === 'ghee' && !picked.includes(id) && holdsGheePick) {
      buzz();
      return;
    }
    picked = picked.includes(id) ? picked.filter((entry) => entry !== id) : [...picked, id];
  }

  async function buyPicked() {
    if (busy || !myTurn || picked.length === 0 || !state) return;
    if (!canBuy(state, uid, picked)) {
      // a move the engine will not take - buzz and drop the selection
      buzz();
      picked = [];
      return;
    }
    busy = true;
    const boughtKinds = picked.map(
      (id) => state?.bazaar.find((card) => card.id === id)?.kind ?? 'ghee'
    );
    play('card');
    try {
      await repository!.append('multi/bought', { cardIds: [...picked], kinds: boughtKinds });
      picked = [];
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'खरीद नहीं हुई';
    }
    busy = false;
  }

  function toggleSell(card: MultiCard) {
    if (!myTurn) return;
    // a ghee pot is being bartered: selling a card at the same time is wrong
    if (gheePicked.length > 0) {
      buzz();
      return;
    }
    const kindOf = (id: string) => me?.hand.find((entry) => entry.id === id)?.kind;
    const current = selling.length > 0 ? kindOf(selling[0]) : null;
    if (current && card.kind !== current) {
      // one kind per sale: mixing two is a wrong move
      buzz();
      selling = [card.id];
      return;
    }
    selling = selling.includes(card.id)
      ? selling.filter((id) => id !== card.id)
      : [...selling, card.id];
  }

  async function sellSelected() {
    if (busy || !myTurn || selling.length === 0) return;
    const kind = me?.hand.find((entry) => entry.id === selling[0])?.kind;
    if (!kind) return;
    busy = true;
    lastSoldKind = kind;
    sellingOut = [...selling];
    await new Promise((resolve) => setTimeout(resolve, 320));
    play('coin');
    try {
      await repository!.append('multi/sold', { kind, cardIds: [...selling] });
      sellingOut = [];
      selling = [];
    } catch (cause) {
      sellingOut = [];
      error = cause instanceof Error ? cause.message : 'बिक्री नहीं हुई';
    }
    busy = false;
  }

  async function sellKind(kind: MultiKind) {
    if (busy || !myTurn || !me) return;
    const ids = me.hand.filter((card) => card.kind === kind).map((card) => card.id);
    if (ids.length === 0) return;
    busy = true;
    try {
      await repository!.append('multi/sold', { kind, cardIds: ids });
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'बिक्री नहीं हुई';
    }
    busy = false;
  }




  function handByKind(): { kind: MultiKind; cards: MultiCard[] }[] {
    if (!me) return [];
    const order: MultiKind[] = [...GOOD_ORDER, 'ghee'];
    return order
      .map((kind) => ({ kind, cards: me.hand.filter((card) => card.kind === kind) }))
      .filter((entry) => entry.cards.length > 0);
  }
</script>

<svelte:head>
  <title>{MODE_NAMES.bazaar}</title>
</svelte:head>

<main>
  <header>
    <a class="back" href="..">← मुख्य पृष्ठ</a>
    <h1>{MODE_NAMES.bazaar}</h1>
    {#if status}<span class="status">{status}</span>{/if}
  </header>

  {#if error}<p class="error">{error}</p>{/if}

  {#if !lobby}
    <section class="panel">
      <h2>नया खेल या कोड से जुड़ें</h2>
      <label>आपका नाम<input bind:value={displayName} maxlength="16" placeholder="व्यापारी का नाम" /></label>
      <button disabled={busy || !displayName.trim()} onclick={createRoom}>नया खेल बनाएँ</button>
      <div class="join">
        <label>गेम कोड<input bind:value={codeInput} maxlength="5" placeholder="ABCDE" /></label>
        <button disabled={busy || !displayName.trim() || !isRoomCode(normalizeRoomCode(codeInput))} onclick={joinRoom}>जुड़ें</button>
      </div>
    </section>
  {:else if !state}
    <section class="panel">
      <h2>कोड: <strong class="code">{gameId}</strong></h2>
      <p>दो से पाँच खिलाड़ी खेल सकते हैं। कोड दोस्तों को भेजें।</p>
      {#if lan && lanUrl}
        <p class="lan-url">
          LAN पर खेल रहे हैं — दूसरे फ़ोन उसी WiFi पर यह पता खोलें:
          <strong>{lanUrl}</strong>
        </p>
      {/if}
      <aside class="rules-mini" aria-label="नियम">
        <h2>नियम</h2>
        <ul>
          <li><img src={coinImg} alt="" /><span>मोहरे + माल = अंक</span></li>
          <li><img src={cardImg('diamond')} alt="" /><span>3+ कार्ड = भाव</span></li>
          <li><img src={cardImg('leather')} alt="" /><span>एक चाल, एक काम</span></li>
          <li><img src={gheeImg} alt="" /><span>घी की बरनी = एक कार्ड</span></li>
          <li><img src={cardImg('card-back')} alt="" /><span>12 दौर, फिर अंक</span></li>
          <li><img src={cardImg('cloth')} alt="" /><span>सबसे ज़्यादा कार्ड पहले</span></li>
        </ul>
      </aside>
      {#if lobby.hostUid === uid && (!lobby.started || state?.finished)}
        <div class="bots">
          <p class="bots-head">इवेंट कार्ड</p>
          <div class="bot-row">
            <button
              class="bot-chip"
              class:on={lobby.options.events}
              type="button"
              disabled={busy}
              onclick={() => setEventsMode(true)}
            >
              हाँ - लिफ़ाफ़ा, मेला, मंदी, चोरी
            </button>
            <button
              class="bot-chip"
              class:on={!lobby.options.events}
              type="button"
              disabled={busy}
              onclick={() => setEventsMode(false)}
            >
              नहीं - सादा खेल
            </button>
          </div>
        </div>
        <div class="bots">
          <p class="bots-head">बॉट जोड़ें</p>
          <div class="bot-row">
            {#each BOTS as bot (bot.id)}
              <button
                class="bot-chip"
                type="button"
                title={bot.blurb}
                disabled={busy || lobby.seats.length >= 5 || lobby.seats.some((seat) => seat.uid === botUid(bot.id))}
                onclick={() => addBot(bot.id)}
              >
                {bot.name}
              </button>
            {/each}
          </div>
        </div>
      {/if}
      <ul class="seats">
        {#each lobby.seats as seat}<li>{seat.name}</li>{/each}
      </ul>
      {#if lobby.hostUid !== uid && !lobby.started}
        <p class="bots-head">इवेंट कार्ड: {lobby.options.events ? 'हाँ' : 'नहीं'}</p>
      {/if}
      {#if lobby.hostUid === uid}
        <button disabled={busy || seatsNeeded} onclick={startGame}>
          {seatsNeeded ? `अभी ${lobby.seats.length} खिलाड़ी · कम से कम 2 चाहिए` : 'खेल शुरू करें'}
        </button>
      {:else}
        <p class="wait">मेज़बान के शुरू करने की प्रतीक्षा…</p>
      {/if}
    </section>
  {:else}
    {#if state.finished}
      <section class="panel finish">
        <h2>खेल समाप्त</h2>
        <div class="honour">
          <span class="seal">
            <img src={sealImg} alt="" aria-hidden="true" />
          </span>
          <p class="jimo">
            <strong>{state.players.find((player) => player.uid === state.winnerUid)?.name ?? ''}</strong>
            को उम्मेद सिंह जी ने मोहर जोधा री से सम्मानित किया!
          </p>
        </div>
        <p class="wait">{state.maxRounds} दौर पूरे हुए</p>
        {#each [...state.players].sort((a, b) => scoreOf(state, b.uid) - scoreOf(state, a.uid)) as player (player.uid)}
          <div class="hand-row" class:winner={state.winnerUid === player.uid}>
            <span class="name-line">
              {player.name}
              {#if state.winnerUid === player.uid}<strong> · विजेता</strong>{/if}
              {#if sealsFor(player.uid) > 0}
                <span class="seals">
                  {#each Array(sealsFor(player.uid)) as _, i (i)}
                    <img src={sealImg} alt="मुहर" />
                  {/each}
                </span>
              {/if}
            </span>
            <strong class="score-detail">
              <span class="stat"><img src={coinImg} alt="मोहरे" />{player.coins}</span>
              <span class="plus">+ {handValue(state, player.uid)} माल</span>
              <span class="total">= {scoreOf(state, player.uid)}</span>
            </strong>
          </div>
        {/each}

        <p class="join-hint">
          कोड: <strong class="code">{gameId}</strong> · दोस्त इसी कोड से अगले खेल में जुड़ सकते हैं
        </p>

        <div class="row replay">
          {#if lobby.hostUid === uid}
            <button disabled={busy} onclick={playAgain}>फिर खेलें</button>
          {:else}
            <button class="ghost" disabled={busy} onclick={leaveRoom}>छोड़ो</button>
            <span class="wait">मेज़बान के फिर खेलने का इंतज़ार…</span>
          {/if}
        </div>

        {#if lobby.history.length > 0}
          <h3 class="room-head">इस कमरे के सारे खेल</h3>
          <table class="room-table">
            <thead>
              <tr>
                <th>खिलाड़ी</th>
                {#each lobby.history as game (game.index)}
                  <th>खेल {game.index + 1}</th>
                {/each}
                <th>यह खेल</th>
                <th>कुल</th>
              </tr>
            </thead>
            <tbody>
              {#each state.players as player (player.uid)}
                <tr>
                  <td>{player.name}</td>
                  {#each lobby.history as game (game.index)}
                    <td>{game.scores.find((score) => score.uid === player.uid)?.score ?? '—'}</td>
                  {/each}
                  <td>{scoreOf(state, player.uid)}</td>
                  <td><strong>{roomTotal(player.uid)}</strong></td>
                </tr>
              {/each}
            </tbody>
          </table>
        {/if}

        <footer class="credit">
  Made with <a href="https://sarvam.ai" target="_blank" rel="noreferrer">Sarvam AI</a>
  by <a href="https://aankhepoetry.in" target="_blank" rel="noreferrer">Aankhe</a>
  (aankhepoetry.in)
</footer>
      </section>
    {:else}
    <section class="bar">
      <span>दौर {state.round}</span>
      <span class:mine={myTurn}>{myTurn ? 'आपकी चाल' : `${state.players.find((p) => p.uid === currentUid(state))?.name ?? '-'} की चाल`}</span>
      {#if me}
        {#if saleNotice}
          {#key saleNotice.key}
            <span class="dalal-note">+{saleNotice.net} · दलाल -{saleNotice.fee}</span>
          {/key}
        {/if}
        <span class="stat coin-stat">
          <img src={coinImg} alt="मोहरे" />{me.coins}
          {#if coinDelta}
            {#key coinDelta.key}
              <span class="coin-fly" class:plus={coinDelta.value > 0} class:minus={coinDelta.value < 0}>
                {coinDelta.value > 0 ? '+' : ''}{coinDelta.value}
              </span>
            {/key}
          {/if}
        </span>
      {/if}
      <span class="mode-tag">{state.maxRounds} दौर</span>
    </section>

    <section class="panel">
      <h2>बाज़ार</h2>
      {#key state.round}
      <div class="bazaar">
        <div class="deck" aria-label={`गद्दी में ${state.deck.length} कार्ड`}>
          <div class="deck-stack">
            <img class="deck-card" src={`${assetBase}/components/card-back.webp`} alt="" />
            <img class="deck-card" src={`${assetBase}/components/card-back.webp`} alt="" />
            <img class="deck-card" src={`${assetBase}/components/card-back.webp`} alt="" />
          </div>
          <span class="deck-count">{state.deck.length}</span>
          <span class="deck-label">गद्दी</span>
        </div>
        {#each state.bazaar as card, i (card.id)}
          <button
            class="card"
            class:picked={picked.includes(card.id) || barterTargets.includes(card.id)}
            style={`--i:${i}`}
            disabled={busy || !myTurn || (gheePicked.length > 0 && card.kind === 'ghee')}
            aria-pressed={picked.includes(card.id) || barterTargets.includes(card.id)}
            onclick={() => (gheePicked.length > 0 ? toggleBarterTarget(card.id) : togglePick(card.id))}
          >
            <img src={`${assetBase}/components/${artFile(card.kind)}.webp`} alt="" />
            <span class="name">{KIND_NAMES[card.kind]}</span>
            {#if card.kind === 'ghee'}
              <span class="pair">बिना दाम</span>
            {:else}
              <span class="pair">
                <span class="cheap">{PRICES[card.kind][0]}</span>
                <span class="slash">/</span>
                <span class="dear">{PRICES[card.kind][1]}</span>
              </span>
            {/if}
          </button>
        {/each}
      </div>
      {/key}
      {#if myTurn && gheePicked.length > 0}
        <div class="buybar">
          <span>{gheePicked.length} घी चुनी · बाज़ार से {barterTargets.length}/{gheePicked.length} कार्ड चुनें</span>
          <button disabled={busy || !canBarter} onclick={doBarter}>
            {canBarter ? 'घी से व्यापार करें' : `${barterTargets.length}/${gheePicked.length} चुने`}
          </button>
        </div>
      {/if}
      {#if myTurn && !hasMove}
        <div class="buybar">
          <span>कोई चाल नहीं बची</span>
          <button disabled={busy} onclick={passTurnAction}>चाल छोड़ें</button>
        </div>
      {/if}
      {#if myTurn}
        <div class="buybar">
          <span>{picked.length} चुने · {pickTotal} मोहरे</span>
          <button disabled={busy || picked.length === 0 || !canAfford} onclick={buyPicked}>
            {canAfford ? 'खरीदें' : 'मोहरे कम हैं'}
          </button>
        </div>
      {/if}
    </section>

    <section class="cols">
      <div class="panel">
        <h2>आपका हाथ</h2>
        {#if !me || me.hand.length === 0}<p class="wait">कोई कार्ड नहीं</p>{/if}
        <div class="hand-stacks">
          {#each handByKind() as group (group.kind)}
            <div class="stack" class:ghee-stack={group.kind === 'ghee'} style={`--n:${group.cards.length}`}>
              <span class="stack-count">×{group.cards.length}</span>
              <div class="stack-cards">
                {#each group.cards as card, i (card.id)}
                  <button
                    class="stack-card"
                    class:selling={selling.includes(card.id)}
                    class:ghee-on={gheePicked.includes(card.id)}
                    class:selling-out={sellingOut.includes(card.id)}
                    class:flip={flipping.includes(card.id)}
                    style={`--i:${i}`}
                    disabled={busy || !myTurn}
                    aria-pressed={selling.includes(card.id) || gheePicked.includes(card.id)}
                    aria-label={`${KIND_NAMES[card.kind]} चुनें`}
                    onpointerdown={() => startHold(card)}
                    onpointerup={clearHold}
                    onpointerleave={clearHold}
                    onpointercancel={clearHold}
                    oncontextmenu={(event) => event.preventDefault()}
                    onclick={() => {
                      if (holdFired) {
                        holdFired = false;
                        return;
                      }
                      if (card.kind === 'ghee') toggleGhee(card.id);
                      else toggleSell(card);
                    }}
                  >
                    <img src={cardImg(card.kind)} alt="" />
                  </button>
                {/each}
              </div>
              <span class="stack-label">{KIND_NAMES[group.kind]}</span>
            </div>
          {/each}
        </div>
        {#if myTurn && selling.length > 0}
          <div class="buybar">
            <span>{selling.length} बेचने के लिए चुने</span>
            <button disabled={busy} onclick={sellSelected}>बेचें</button>
          </div>
        {/if}
      </div>

      <div class="panel" id="players-panel" class:pulse={pulsing === 'players'} style={`--ev-rgb: ${pulseRgb}`}>
        <h2>व्यापारी</h2>
        {#each tablePlayers as player (player.uid)}
          <div class="hand-row" class:me={player.uid === uid}>
            <span>
              {player.name}
              {#if player.uid === uid}<strong class="you"> · आप</strong>{/if}
            </span>
            <span class="stats">
              <span class="stat"><img src={coinImg} alt="मोहरे" />{player.coins}</span>
              <span class="cards">{player.hand.length} कार्ड</span>
            </span>
          </div>
        {/each}
      </div>
    </section>

    <section class="panel" id="bhaav-panel" class:pulse={pulsing === 'bhaav'} style={`--ev-rgb: ${pulseRgb}`}>
        <h2>भाव</h2>
        <div class="bhaav-grid">
          {#each GOOD_ORDER as kind (kind)}
            {@const tier = priceTier(state, kind)}
            {@const price = priceOf(state, kind)}
            <div class="bhaav-item">
              <img src={cardImg(kind)} alt="" />
              <div>
                <strong>{KIND_NAMES[kind]}</strong>
                <span class="bhaav-price" class:cheap={tier === 0} class:dear={tier === 1}>{price} मोहरे</span>
                <span class="bhaav-tier" class:cheap={tier === 0} class:dear={tier === 1}>{tier === 0 ? 'भाव' : 'महँगा'}</span>
              </div>
            </div>
          {/each}
        </div>
    </section>
    {/if}
  {/if}
  {#if $page.url.searchParams.get('debug') === '1'}
    <div class="bot-debug">
      <strong>bot debug</strong>
      <span>turn: {botDebug.turn}</span>
      <span>host: {botDebug.host}</span>
      <span>key: {botDebug.key}</span>
      <span>sent: {botDebug.sent}</span>
      {#if botDebug.error}<span class="err">error: {botDebug.error}</span>{/if}
    </div>
  {/if}
  {#if eventNote && eventStage >= 0 && state}
    <div
      class="ev-overlay"
      data-kind={eventNote.kind}
      class:lift={eventStage >= 1}
      class:flip={eventNote.kind === 'lifafa' && eventStage >= 2}
      class:gift={eventNote.kind === 'lifafa' && eventStage >= 3}
      class:red={eventNote.kind === 'mandi'}
      class:fly={eventStage >= 2 && (eventNote.kind === 'mela' || eventNote.kind === 'chori')}
      role="status"
      aria-live="polite"
    >
      <div class="ev-row">
        {#each state.bazaar as card, i (card.id)}
          <div class="ev-mini" style={`--i:${i}`}>
            <img src={cardImg(card.kind)} alt="" />
          </div>
        {/each}
        <div class="ev-card" style={`--fx:${flyX}px; --fy:${flyY}px`}>
          <img
            class="ev-face ev-front"
            src={eventNote.kind === 'lifafa' && eventStage >= 3 ? coinsImg : cardImg(eventNote.kind)}
            alt=""
          />
          <img class="ev-face ev-back" src={cardBackImg} alt="" />
        </div>
      </div>

      {#if eventNote.kind === 'lifafa' && eventStage >= 3}
        <p class="ev-line">लिफ़ाफ़ा मिला - सबको {LIFAFA_COINS} मोहरे</p>
        <div class="ev-gifts">
          {#each state.players as player, i (player.uid)}
            <span class="ev-gift" style={`--i:${i}`}>
              <img src={coinImg} alt="" />{player.name} +{LIFAFA_COINS}
            </span>
          {/each}
        </div>
      {/if}

      {#if eventNote.kind === 'mela' && eventStage >= 3}
        <p class="ev-line">मेला लगा - आज सब भाव पर</p>
      {/if}

      {#if eventNote.kind === 'mandi' && eventStage >= 2}
        <div class="ev-eaten">
          {#each eventNote.eaten ?? [] as kind, i (kind + i)}
            <span class="ev-eaten-card" style={`--i:${i}`}>
              <img src={cardImg(kind)} alt="" />
            </span>
          {/each}
        </div>
        <p class="ev-line">मंदी - दो माल खा गई</p>
      {/if}

      {#if eventNote.kind === 'chori' && eventStage >= 3}
        <p class="ev-line">चोरी - मोहरे गए</p>
        <div class="ev-gifts">
          {#each state.players.filter((player) => (eventNote.robbed ?? []).includes(player.uid)) as player, i (player.uid)}
            <span class="ev-gift" style={`--i:${i}`}>
              <img src={coinImg} alt="" />{player.name} 0
            </span>
          {/each}
        </div>
      {/if}
    </div>
  {/if}

  {#if buzzFlash > 0}
    {#key buzzFlash}
      <div class="buzz-flash" aria-hidden="true"></div>
    {/key}
  {/if}

  {#if roundBanner}
    <div class="round-banner" role="status">
      <strong>दौर {roundBanner.round}</strong>
      <span>{roundBanner.name ? `${roundBanner.name} की चाल` : 'खेल शुरू'}</span>
    </div>
  {/if}
</main>

<style>
  .buzz-flash {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: #d81e1e;
    opacity: 0;
    pointer-events: none;
    animation: buzz-flash 0.55s ease-in-out;
  }
  @keyframes buzz-flash {
    0% { opacity: 0; }
    35% { opacity: 0.3; }
    65% { opacity: 0.3; }
    100% { opacity: 0; }
  }

  main { max-width: 76rem; margin: 0 auto; padding: 1.1rem; display: grid; gap: 0.9rem; font-size: 1.02rem; }
  header { display: flex; align-items: center; gap: 0.8rem; flex-wrap: wrap; }
  h1 { font-family: var(--font-display); font-size: 1.3rem; margin: 0; }
  h2 { font-family: var(--font-display); font-size: 1.05rem; margin: 0 0 0.5rem; }
  .back { color: var(--ink); text-decoration: none; border: 1px solid var(--line); padding: 0.25rem 0.6rem; border-radius: 99rem; font-size: 0.85rem; }
  .status { font-size: 0.8rem; color: var(--bandhani); }
  .panel { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); padding: 0.8rem; box-shadow: var(--shadow); }
  .cols { display: grid; gap: 0.8rem; grid-template-columns: minmax(0, 1fr) minmax(13rem, 30%); }
  .bar { display: flex; align-items: center; gap: 1.1rem; flex-wrap: wrap;
         font-size: 1.18rem; font-weight: 600; padding: 0.8rem 1.1rem;
         background: var(--surface-soft); border-radius: var(--radius); }
  .bar .mine { font-weight: 700; color: var(--bandhani); }
  .bazaar { display: grid; gap: 0.5rem; grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr)); }
  .card { display: grid; gap: 0.15rem; justify-items: center; padding: 0.4rem;
          border: 1px solid var(--line); border-radius: var(--radius-sm);
          background: var(--paper); color: var(--ink); cursor: pointer; }
  .deck { display: grid; justify-items: center; gap: 0.15rem; padding: 0.4rem 0.4rem 0.4rem 0.15rem; }
  .deck-stack { position: relative; width: 100%; aspect-ratio: 1; }
  .deck-card { position: absolute; inset: 0; width: 100%; height: 100%;
               object-fit: cover; border-radius: 4px; border: 1px solid var(--line);
               box-shadow: 0 2px 6px rgb(30 63 102 / 22%); }
  .deck-card:nth-child(1) { transform: translate(0, 0); }
  .deck-card:nth-child(2) { transform: translate(-3px, -3px); }
  .deck-card:nth-child(3) { transform: translate(-6px, -6px); }
  .deck-stack { animation: deck-settle 520ms cubic-bezier(0.2, 0.8, 0.25, 1) both; }
  @keyframes deck-settle {
    0% { transform: scale(0.86) rotate(-4deg); opacity: 0.4; }
    60% { transform: scale(1.04) rotate(1deg); opacity: 1; }
    100% { transform: scale(1) rotate(0); opacity: 1; }
  }
  .deck-count { font-size: 0.95rem; font-weight: 700; color: var(--ink); }
  .deck-label { font-size: 0.78rem; opacity: 0.75; }
  .card:disabled { opacity: 0.55; cursor: not-allowed; }
  .card img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 4px; }
  .card .name { font-size: 1.02rem; font-weight: 600; margin-top: 0.15rem; }
  .bazaar .card { animation: deal-in 420ms cubic-bezier(0.2, 0.8, 0.25, 1) both;
                  animation-delay: calc(var(--i, 0) * 45ms); }
  @keyframes deal-in {
    from { opacity: 0; transform: translateY(-0.9rem) rotate(-4deg) scale(0.9); }
    to { opacity: 1; transform: translateY(0) rotate(0) scale(1); }
  }
  .mini-btn.ghee-on .mini { outline: 3px solid #ffdd84; outline-offset: 1px; }
  .mini-btn.selling-out { animation: sell-out 320ms ease-in both; }
  @keyframes sell-out {
    from { transform: translateY(0) scale(1); opacity: 1; }
    to { transform: translateY(1.4rem) scale(0.7); opacity: 0; }
  }
  .card { position: relative; }
  .card .pair { display: inline-flex; align-items: center; gap: 0.2rem; font-size: 0.9rem; font-weight: 700; }
  .card .pair .cheap { color: var(--cheap); }
  .card .pair .dear { color: var(--dear); }
  .card .pair .slash { opacity: 0.45; }
  .card .price { font-size: 0.9rem; font-weight: 700; }
  .card .price.cheap, .card .tier.cheap { color: var(--cheap); }
  .card .price.dear,  .card .tier.dear  { color: var(--dear); }
  .card .tier { font-size: 0.75rem; }
  .hand-row { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; padding: 0.3rem 0; border-bottom: 1px solid var(--line); font-size: 0.85rem; }
  .row { display: flex; gap: 0.5rem; flex-wrap: wrap; align-items: center; margin-top: 0.5rem; }
  .chips { display: flex; gap: 0.3rem; flex-wrap: wrap; margin: 0.3rem 0; }
  .chip { font-size: 0.75rem; padding: 0.2rem 0.5rem; border-radius: 99rem; border: 1px solid var(--line); background: var(--paper); }
  .chip.on { background: var(--indigo); color: #fff; }
  label { display: grid; gap: 0.2rem; font-size: 0.8rem; }
  label.inline { display: flex; align-items: center; gap: 0.4rem; }
  input, select { padding: 0.4rem; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--paper); color: var(--ink); font: inherit; }
  input[type='number'] { width: 4rem; }
  button { padding: 0.45rem 0.9rem; border: 0; border-radius: 99rem; background: var(--indigo); color: #fff; font: inherit; cursor: pointer; }
  button:disabled { opacity: 0.5; cursor: not-allowed; }
  button.secondary { background: var(--sandstone); }
  .join { display: flex; gap: 0.5rem; align-items: end; margin-top: 0.6rem; }
  .code { letter-spacing: 0.2em; font-size: 1.4rem; }
  .seats { list-style: none; padding: 0; display: grid; gap: 0.25rem; }
  .error { background: #7a1f1f; color: #fff; padding: 0.5rem 0.8rem; border-radius: var(--radius-sm); }
  .wait, .hint { font-size: 0.8rem; opacity: 0.7; margin: 0.2rem 0; }
  .finish { border-color: var(--brass); }
  .jimo { font-size: 1.5rem; line-height: 1.35; }
  .honour { display: flex; align-items: center; gap: 0.9rem; margin: 0.6rem 0 0.9rem;
            padding: 0.8rem 1rem; border-radius: var(--radius);
            background: linear-gradient(180deg, var(--surface), var(--paper));
            border: 1px solid var(--brass); }
  .seal { position: relative; width: 6.5rem; height: 6.5rem; flex: 0 0 auto;
          border-radius: 50%; }
  .honour img { width: 100%; height: 100%; object-fit: cover; border-radius: 50%;
                border: 3px solid var(--brass); display: block;
                box-shadow: 0 0.4rem 1rem rgb(120 80 20 / 25%);
                animation:
                  seal-in 620ms cubic-bezier(0.2, 0.9, 0.25, 1) both,
                  seal-glow 3.4s ease-in-out 700ms infinite; }
  @keyframes seal-glow {
    0%, 100% { box-shadow: 0 0.4rem 1rem rgb(120 80 20 / 25%); }
    50% {
      box-shadow:
        0 0.4rem 1.5rem rgb(201 162 39 / 55%),
        0 0 0 0.4rem rgb(201 162 39 / 12%);
    }
  }
  .replay { margin-top: 0.9rem; }
  .bots { margin: 0.6rem 0 0.8rem; }
  .bots-head { margin: 0 0 0.35rem; font-size: 0.85rem; opacity: 0.8; }
  .bot-row { display: flex; flex-wrap: wrap; gap: 0.35rem; }
  .bot-chip { padding: 0.3rem 0.7rem; border-radius: 99rem; border: 1px solid var(--line);
              background: var(--surface); color: var(--ink); font: inherit; font-size: 0.85rem;
              cursor: pointer; }
  .bot-chip:disabled { opacity: 0.4; cursor: not-allowed; }
  .bot-chip.on { background: var(--indigo); color: #fff; border-color: var(--indigo); }
  .join-hint { margin: 0.4rem 0 0; font-size: 0.9rem; opacity: 0.85; }
  .lan-url { margin: 0.4rem 0 0; font-size: 0.92rem; opacity: 0.9; }
  .lan-url strong { word-break: break-all; }
  .ghost { background: var(--surface); color: var(--ink); border: 1px solid var(--line); }
  .bot-chip:hover:not(:disabled) { border-color: var(--brass); }
  .name-line { display: inline-flex; align-items: center; gap: 0.35rem; flex-wrap: wrap; }
  .seals { display: inline-flex; gap: 0.15rem; }
  .seals img { width: 1.25rem; height: 1.25rem; border-radius: 50%; object-fit: cover;
               border: 1px solid var(--brass); }
  .credit {
    margin: 1.1rem 0 0.2rem;
    padding-top: 0.7rem;
    border-top: 1px solid var(--line);
    font-size: 0.78rem;
    opacity: 0.7;
    text-align: center;
  }
  .credit a { color: inherit; text-decoration: underline; text-underline-offset: 2px; }
  .room-head { margin: 1.2rem 0 0.5rem; font-size: 1.05rem; }
  .room-table { width: 100%; border-collapse: collapse; font-size: 0.92rem; }
  .room-table th, .room-table td { border-bottom: 1px solid var(--line);
                                   padding: 0.35rem 0.5rem; text-align: start; }
  .room-table th { font-weight: 700; opacity: 0.8; }
  .room-table td:last-child, .room-table th:last-child { text-align: end; }
  .honour p { margin: 0; font-size: 1.2rem; line-height: 1.55; }
  @keyframes seal-in {
    from { transform: scale(0.4) rotate(-18deg); opacity: 0; }
    60% { transform: scale(1.08) rotate(4deg); opacity: 1; }
    to { transform: scale(1) rotate(0); opacity: 1; }
  }
  .finish h2 { font-size: 1.5rem; }
  .hand-row.winner { background: var(--surface-soft); border-radius: var(--radius-sm); padding-inline: 0.4rem; }
  .score-detail { display: inline-flex; align-items: center; gap: 0.45rem; flex-wrap: wrap; font-size: 0.85rem; }
  .score-detail .plus { opacity: 0.75; }
  .score-detail .total { font-size: 1.05rem; font-weight: 700; color: var(--bandhani); }
  .stat { display: inline-flex; align-items: center; gap: 0.32rem; font-size: 1rem; }
  .stat img { width: 1.95rem; height: 1.95rem; border-radius: 50%; object-fit: cover; }
  .stats { display: inline-flex; align-items: center; gap: 0.7rem; }
  .cards { font-size: 0.8rem; opacity: 0.75; }
  .hand-cards { display: inline-flex; gap: 0.22rem; flex-wrap: wrap; perspective: 420px; }
  .mini { width: 2.05rem; height: 2.05rem; border-radius: 4px; object-fit: cover; border: 1px solid var(--line); }
  .mini.flip { animation: card-flip-in 820ms ease-in-out both; }
  .mini-btn { padding: 0; border: 0; background: transparent; cursor: pointer; line-height: 0; }
  .mini-btn.selling .mini { outline: 3px solid var(--bandhani); outline-offset: 1px; }
  .bhaav-grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 0.45rem; }
  .bhaav-item { display: flex; gap: 0.45rem; align-items: center; padding: 0.45rem;
                border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--paper); }
  .bhaav-item img { width: 2.6rem; height: 2.6rem; border-radius: 4px; object-fit: cover; }
  .bhaav-item strong { display: block; font-size: 1rem; }
  .bhaav-price { display: block; font-size: 1.12rem; font-weight: 700; }
  .bhaav-tier { font-size: 0.82rem; }
  .bhaav-price.cheap, .bhaav-tier.cheap { color: var(--cheap); }
  .bhaav-price.dear,  .bhaav-tier.dear  { color: var(--dear); }
  .bot-debug { position: fixed; left: 0.6rem; bottom: 0.6rem; z-index: 60;
               display: grid; gap: 0.1rem; padding: 0.5rem 0.7rem; border-radius: 8px;
               background: rgb(0 0 0 / 82%); color: #9df; font: 11px/1.4 monospace;
               pointer-events: none; max-width: 26rem; }
  .bot-debug strong { color: #ffdd84; }
  .bot-debug .err { color: #ff9d94; }
  .pulse { animation: panel-pulse 900ms ease-in-out 2; }
  @keyframes panel-pulse {
    0%, 100% { box-shadow: var(--shadow); }
    50% { box-shadow: 0 0 0 3px rgb(var(--ev-rgb)), 0 0 2rem rgb(var(--ev-rgb) / 55%); }
  }
  .hand-row.me { font-weight: 700; }
  .you { opacity: 0.8; font-weight: 600; }
  .ev-overlay {
    position: fixed; inset: 0; z-index: 70; display: grid; place-content: center;
    justify-items: center; gap: 1rem; padding: 1rem;
    background: rgb(8 14 26 / 80%); backdrop-filter: blur(2px);
    transition: background 400ms;
    --ev-rgb: 201 162 39;
  }
  /* हर कार्ड की अपनी चमक - उसी तस्वीर का रंग */
  .ev-overlay[data-kind='lifafa'] { --ev-rgb: 143 231 255; }
  .ev-overlay[data-kind='mela'] { --ev-rgb: 143 255 149; }
  .ev-overlay[data-kind='mandi'] { --ev-rgb: 255 197 124; }
  .ev-overlay[data-kind='chori'] { --ev-rgb: 255 162 157; }
  /* मेला / चोरी: कार्ड panel तक उड़ता है, पर्दा हट जाता है */
  .ev-overlay.fly { background: transparent; backdrop-filter: none; }
  .ev-row { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center;
            justify-content: center; }
  .ev-mini { width: 3.6rem; height: 3.6rem; border-radius: 8px; overflow: hidden;
             border: 1px solid var(--line);
             animation: ev-deal 420ms cubic-bezier(0.2, 0.8, 0.25, 1) both;
             animation-delay: calc(var(--i, 0) * 60ms); }
  .ev-mini img { width: 100%; height: 100%; object-fit: cover; }
  .ev-overlay.lift .ev-mini { opacity: 0; transform: scale(0.92); transition: opacity 500ms, transform 500ms; }
  .ev-card { position: relative; width: 3.6rem; height: 3.6rem; transform-style: preserve-3d;
             transition: width 700ms cubic-bezier(0.2, 0.8, 0.25, 1),
                         height 700ms cubic-bezier(0.2, 0.8, 0.25, 1),
                         transform 620ms cubic-bezier(0.2, 0.8, 0.25, 1); }
  .ev-face { position: absolute; inset: 0; width: 100%; height: 100%;
             object-fit: cover; border-radius: 10px;
             border: 2px solid rgb(var(--ev-rgb));
             backface-visibility: hidden; }
  .ev-back { transform: rotateY(180deg); }
  .ev-overlay.lift .ev-card { width: 13rem; height: 13rem; }
  .ev-overlay.lift .ev-face { border-radius: 16px; border-width: 3px;
    box-shadow: 0 0 2.4rem rgb(var(--ev-rgb) / 70%), 0 0 5rem rgb(var(--ev-rgb) / 35%);
    animation: ev-glow 1.5s ease-in-out infinite alternate; }
  .ev-overlay.flip .ev-card { transform: rotateY(180deg); }
  .ev-overlay.gift .ev-card { transform: rotateY(360deg); }
  /* मंदी: अपने ही रंग की चमक, ज़रा तेज़ */
  .ev-overlay.red.lift .ev-face { animation-duration: 1.1s; }
  /* मेला / चोरी: panel तक उड़ान */
  .ev-overlay.fly .ev-card {
    transform: translate(var(--fx, 0), var(--fy, 0)) scale(0.5) rotate(-8deg);
  }
  .ev-overlay.fly .ev-face { animation: none; }
  .ev-line { margin: 0; font-size: 1.25rem; font-weight: 700;
             color: rgb(var(--ev-rgb)); text-align: center;
             background: #0a1c33; padding: 0.35rem 1rem; border-radius: 0.7rem;
             border: 1px solid rgb(var(--ev-rgb) / 45%);
             box-shadow: 0 0.4rem 1.2rem rgb(0 0 0 / 45%); }
  .ev-gifts { display: flex; gap: 0.5rem; flex-wrap: wrap; justify-content: center; }
  .ev-gift { display: inline-flex; align-items: center; gap: 0.35rem;
             padding: 0.35rem 0.75rem; border-radius: 99rem;
             background: #0a1c33; color: #eaf1ff;
             border: 1px solid rgb(var(--ev-rgb)); font-weight: 600;
             animation: ev-gift-in 420ms cubic-bezier(0.2, 0.8, 0.25, 1) both;
             animation-delay: calc(var(--i, 0) * 150ms); }
  .ev-gift img { width: 1.6rem; height: 1.6rem; object-fit: cover; border-radius: 50%; }
  .ev-eaten { display: flex; gap: 0.6rem; justify-content: center; }
  .ev-eaten-card { width: 3rem; height: 3rem; border-radius: 8px; overflow: hidden;
                   border: 1px solid rgb(var(--ev-rgb)); animation: ev-eaten 700ms ease-in both;
                   animation-delay: calc(var(--i, 0) * 140ms); }
  .ev-eaten-card img { width: 100%; height: 100%; object-fit: cover; }
  @keyframes ev-deal {
    from { opacity: 0; transform: translateY(-0.7rem) scale(0.9); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }
  @keyframes ev-glow {
    from { box-shadow: 0 0 1.6rem rgb(var(--ev-rgb) / 55%), 0 0 3.5rem rgb(var(--ev-rgb) / 25%); }
    to { box-shadow: 0 0 3rem rgb(var(--ev-rgb) / 85%), 0 0 6rem rgb(var(--ev-rgb) / 45%); }
  }
  @keyframes ev-eaten {
    from { opacity: 0; transform: translateY(1.4rem) scale(1.25); }
    to { opacity: 1; transform: translateY(0) scale(0.85); }
  }
  @keyframes ev-gift-in {
    from { opacity: 0; transform: translateY(0.6rem) scale(0.9); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }
  .round-banner { position: fixed; left: 50%; top: 18%; z-index: 50; transform: translateX(-50%);
                  display: grid; gap: 0.15rem; padding: 1rem 1.8rem; text-align: center;
                  background: #133c6c; color: #fff; border-radius: var(--radius);
                  box-shadow: var(--shadow-lg); pointer-events: none;
                  animation: banner-in 260ms ease-out both; }
  .round-banner strong { font-family: var(--font-display); font-size: 1.9rem; color: #ffdd84; }
  .round-banner span { font-size: 0.95rem; }
  @keyframes banner-in { from { opacity: 0; transform: translate(-50%, -0.5rem) scale(0.96); }
                         to { opacity: 1; transform: translate(-50%, 0) scale(1); } }
  .coin-stat { position: relative; }
  .dalal-note { display: inline-block; margin-inline-start: 0.4rem; padding: 0.1rem 0.5rem;
                border-radius: 99rem; background: var(--surface); border: 1px solid var(--brass);
                color: var(--ink); font-size: 0.78rem; font-weight: 600;
                animation: dalal-in 1.8s ease-out both; }
  @keyframes dalal-in {
    0% { opacity: 0; transform: translateY(0.3rem); }
    12% { opacity: 1; transform: translateY(0); }
    80% { opacity: 1; }
    100% { opacity: 0; }
  }
  .coin-fly { position: absolute; left: 0.1rem; top: -0.15rem; font-weight: 700; font-size: 0.9rem;
              pointer-events: none; animation: coin-fly 1.1s ease-out both; }
  .coin-fly.plus { color: var(--cheap); }
  .coin-fly.minus { color: var(--dear); }
  @keyframes coin-fly {
    0% { transform: translateY(0) scale(0.8); opacity: 0; }
    20% { opacity: 1; }
    100% { transform: translateY(-1.7rem) scale(1.1); opacity: 0; }
  }
  .hand-label { font-size: 0.88rem; opacity: 0.8; }
  @keyframes card-flip-in {
    0% { transform: rotateY(96deg) scale(0.82); opacity: 0; }
    55% { transform: rotateY(0deg) scale(1.04); opacity: 1; }
    100% { transform: rotateY(0deg) scale(1); opacity: 1; }
  }
  .mode-tag { font-size: 0.95rem; padding: 0.2rem 0.7rem; border-radius: 99rem;
              border: 1px solid var(--line); opacity: 0.85; }
  .rules-mini { box-sizing: border-box; width: min(38rem, 100%); margin: 1rem auto; padding: 0.9rem 1rem;
                background: #133c6c; color: #fff; border-radius: var(--radius);
                box-shadow: var(--shadow); text-align: center; }
  .rules-mini h2 { margin: 0 0 0.65rem; font-family: var(--font-display); font-size: 1.25rem; color: #ffdd84; }
  .rules-mini ul { margin: 0; padding: 0; list-style: none; display: grid;
                   grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr)); gap: 0.55rem; }
  .rules-mini li { display: flex; align-items: center; gap: 0.45rem; text-align: start;
                   font-size: 0.9rem; line-height: 1.35; }
  .rules-mini img { width: 1.9rem; height: 1.9rem; border-radius: 6px; object-fit: cover; flex: 0 0 auto; }
  .end-mode { display: grid; gap: 0.2rem; font-size: 0.82rem; margin: 0.4rem 0; }
  .card.picked { outline: 3px solid var(--bandhani); outline-offset: 1px;
                 background: var(--surface); color: var(--ink); }
  .buybar { display: flex; justify-content: space-between; align-items: center; gap: 0.6rem;
            margin-top: 0.6rem; padding-top: 0.6rem; border-top: 1px solid var(--line); font-size: 0.85rem; }
  .hand-stacks { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
                 gap: 0.9rem 0.6rem; padding: 0.4rem 0 0.2rem; }
  .stack { display: grid; justify-items: center; gap: 0.28rem; }
  .stack-count { font-size: 1.45rem; font-weight: 800; line-height: 1;
                 color: var(--ink); letter-spacing: 0.01em; }
  .stack-cards { position: relative;
                 width: calc(7rem + (var(--n, 1) - 1) * 1.15rem);
                 height: calc(7rem + (var(--n, 1) - 1) * 0.45rem); }
  .stack-card { position: absolute;
                top: calc(var(--i, 0) * 0.45rem);
                left: calc(var(--i, 0) * 1.15rem);
                width: 7rem; height: 7rem; padding: 0; border: 1px solid var(--line);
                border-radius: 6px; background: var(--surface); cursor: pointer;
                transform: rotate(calc((var(--i, 0) - (var(--n, 1) - 1) / 2) * 7deg));
                transform-origin: 50% 85%;
                line-height: 0;
                box-shadow: 0 3px 8px rgb(30 63 102 / 22%); }
  .stack-card img { display: block; width: 100%; height: 100%;
                    border-radius: 5px; object-fit: cover; }
  .stack-card.selling { outline: 3px solid var(--bandhani); outline-offset: 1px; }
  .stack-card.ghee-on { outline: 3px solid #ffdd84; outline-offset: 1px; }
  .stack-card.flip { animation: card-flip-in 820ms ease-in-out both; }
  .stack-label { font-size: 0.95rem; opacity: 0.85; text-align: center; }
  .ghee-stack .stack-card { border-color: var(--brass); }

  @media (max-width: 900px) {
    .cols { grid-template-columns: 1fr; }
    .bhaav-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .hand-stacks { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.6rem 0.4rem; }
    .stack-cards, .stack-card { width: 5.2rem; height: 5.2rem; }
    .stack-cards { width: calc(5.2rem + (var(--n, 1) - 1) * 0.8rem); }
    .stack-card { left: calc(var(--i, 0) * 0.8rem); top: calc(var(--i, 0) * 0.32rem); }
    .stack-count { font-size: 1rem; }
  }
  @media (max-width: 640px) {
    .cols { grid-template-columns: 1fr; }
    .bhaav-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .hand-stacks { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .stack-cards, .stack-card { width: 4.2rem; height: 4.2rem; }
    .stack-cards { width: calc(4.2rem + (var(--n, 1) - 1) * 0.62rem); }
    .stack-card { left: calc(var(--i, 0) * 0.62rem); top: calc(var(--i, 0) * 0.26rem); }
    .stack-count { font-size: 0.92rem; }
    main { font-size: 0.95rem; }
  }
</style>
