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
    PRICES,
    DALAL_FEE,
    GOOD_ORDER,
    type MultiCard,
    type MultiKind,
    type MultiLobby
  } from '$lib/multi/engine';
  import { artFile, MODE_NAMES } from '$lib/config';

  const KIND_NAMES: Record<MultiKind, string> = {
    diamond: 'सोना',
    gold: 'चाँदी',
    silver: 'छित्तर',
    cloth: 'बंधेज',
    spice: 'मिर्ची',
    leather: 'नमकीन',
    ghee: 'घी की बरनी'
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

  const ROUNDS = 12;

  // artwork
  const coinImg = `${assetBase}/components/coin.webp`;
  const gheeImg = `${assetBase}/components/${artFile('ghee')}.webp`;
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

  // ghee barter: one pot, market only
  const gheeCount = $derived((me?.hand ?? []).filter((card) => card.kind === 'ghee').length);
  const holdsGhee = $derived(gheeCount > 0);

  /** One tap: spend a ghee on that card, right now. */
  async function barterOne(cardId: string) {
    if (busy || !myTurn || !holdsGhee) return;
    busy = true;
    await repository!.append('multi/bartered', { cardIds: [cardId] });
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

  // bazaar selection
  let picked = $state<string[]>([]);
  let lastTurn = $state('');

  // trade form
  let tradeTo = $state('');
  let tradeGive = $state<string[]>([]);
  let tradeWant = $state<MultiKind>('diamond');

  const state = $derived(lobby?.state ?? null);
  const myTurn = $derived(state ? currentUid(state) === uid : false);
  const me = $derived(state?.players.find((p) => p.uid === uid) ?? null);
  const others = $derived(state?.players.filter((p) => p.uid !== uid) ?? []);
  const myOffer = $derived(state?.offer && state.offer.toUid === uid ? state.offer : null);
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

  onMount(async () => {
    try {
      const services = await initializeFirebase();
      uid = services.auth.currentUser?.uid ?? '';
      if (!uid) throw new Error('साइन-इन नहीं हो सका');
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
        await attach(codeInput, services.db);
        if (presetName) {
          await repository!.append('multi/joined', { name: presetName });
        }
      }
      status = '';
    } catch (cause) {
      status = '';
      error = cause instanceof Error ? cause.message : 'Firebase उपलब्ध नहीं';
    }
  });

  async function attach(id: string, db: Parameters<typeof createGameRepository>[0]) {
    if (!uid) throw new Error('साइन-इन नहीं हो सका');
    repository = createGameRepository(db, id, uid);
    repository.subscribe(
      (events) => {
        lobby = reduceMulti(id, events.map((e) => ({ type: e.type, payload: e.payload, actorUid: e.actorUid })));
      },
      (cause) => { error = cause.message; },
      (next) => { status = next === 'synced' ? '' : next === 'offline' ? 'ऑफ़लाइन' : 'समकालिक…'; }
    );
  }

  async function createRoom() {
    if (!displayName.trim() || busy) return;
    busy = true; error = '';
    try {
      const services = await initializeFirebase();
      uid = services.auth.currentUser?.uid ?? '';
      if (!uid) throw new Error('साइन-इन नहीं हो सका');
      let code = generateRoomCode();
      let tries = 0;
      while (tries < 8 && (await gameRoomExists(services.db, code))) { code = generateRoomCode(); tries += 1; }
      gameId = code;
      await attach(code, services.db);
      await repository!.append('multi/created', { name: displayName.trim() });
    } catch (cause) { error = cause instanceof Error ? cause.message : 'खेल नहीं बना'; }
    busy = false;
  }

  async function joinRoom() {
    const code = normalizeRoomCode(codeInput);
    if (!displayName.trim() || !isRoomCode(code) || busy) return;
    busy = true; error = '';
    try {
      const services = await initializeFirebase();
      uid = services.auth.currentUser?.uid ?? '';
      if (!uid) throw new Error('साइन-इन नहीं हो सका');
      const kind = await roomKind(services.db, code);
      if (kind === 'empty') throw new Error('यह गेम कोड मौजूद नहीं है - कोड जाँचें');
      if (kind === 'classic') {
        busy = false;
        goto(`/?gameId=${code}`);
        return;
      }
      gameId = code;
      await attach(code, services.db);
      await repository!.append('multi/joined', { name: displayName.trim() });
    } catch (cause) { error = cause instanceof Error ? cause.message : 'खेल में नहीं जुड़ सके'; }
    busy = false;
  }

  async function startGame() {
    if (busy) return;
    busy = true;
    await repository!.append('multi/started', { rounds: ROUNDS });
    busy = false;
  }

  function togglePick(id: string) {
    picked = picked.includes(id) ? picked.filter((entry) => entry !== id) : [...picked, id];
  }

  async function buyPicked() {
    if (busy || !myTurn || picked.length === 0) return;
    busy = true;
    await repository!.append('multi/bought', { cardIds: [...picked] });
    picked = [];
    busy = false;
  }

  function toggleSell(card: MultiCard) {
    if (!myTurn) return;
    const kindOf = (id: string) => me?.hand.find((entry) => entry.id === id)?.kind;
    const current = selling.length > 0 ? kindOf(selling[0]) : null;
    if (current && card.kind !== current) {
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
    await repository!.append('multi/sold', { kind, cardIds: [...selling] });
    sellingOut = [];
    selling = [];
    busy = false;
  }

  async function sellKind(kind: MultiKind) {
    if (busy || !myTurn || !me) return;
    const ids = me.hand.filter((card) => card.kind === kind).map((card) => card.id);
    if (ids.length === 0) return;
    busy = true;
    await repository!.append('multi/sold', { kind, cardIds: ids });
    busy = false;
  }

  async function sendOffer() {
    if (busy || !myTurn || !tradeTo) return;
    busy = true;
    await repository!.append('multi/offered', {
      toUid: tradeTo,
      giveCards: tradeGive,

      wantKind: tradeWant,
    });
    tradeGive = []; tradeTo = '';
    busy = false;
  }

  async function acceptOffer() { busy = true; await repository!.append('multi/accepted', {}); busy = false; }
  async function declineOffer() { busy = true; await repository!.append('multi/declined', {}); busy = false; }

  function toggleGive(id: string) {
    tradeGive = tradeGive.includes(id) ? tradeGive.filter((x) => x !== id) : [...tradeGive, id];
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
      <p>दो से चार खिलाड़ी खेल सकते हैं। कोड दोस्तों को भेजें।</p>
      <aside class="rules-mini" aria-label="नियम">
        <h2>नियम</h2>
        <ul>
          <li><img src={coinImg} alt="" /><span>सिक्के + माल = अंक</span></li>
          <li><img src={cardImg('diamond')} alt="" /><span>3+ कार्ड = भाव</span></li>
          <li><img src={cardImg('leather')} alt="" /><span>एक चाल, एक काम</span></li>
          <li><img src={gheeImg} alt="" /><span>घी = एक कार्ड</span></li>
          <li><img src={cardImg('card-back')} alt="" /><span>12 दौर, फिर अंक</span></li>
        </ul>
      </aside>
      <ul class="seats">
        {#each lobby.seats as seat}<li>{seat.name}</li>{/each}
      </ul>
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
          <img src={sealImg} alt="" aria-hidden="true" />
          <p>
            <strong>{state.players.find((player) => player.uid === state.winnerUid)?.name ?? ''}</strong>
            को राव जोधा ने मुहर जोधा री से सम्मानित किया
          </p>
        </div>
        <p class="wait">{state.maxRounds} दौर पूरे हुए</p>
        {#each [...state.players].sort((a, b) => scoreOf(state, b.uid) - scoreOf(state, a.uid)) as player (player.uid)}
          <div class="hand-row" class:winner={state.winnerUid === player.uid}>
            <span>
              {player.name}
              {#if state.winnerUid === player.uid}<strong> · विजेता</strong>{/if}
            </span>
            <strong class="score-detail">
              <span class="stat"><img src={coinImg} alt="सिक्के" />{player.coins}</span>
              <span class="plus">+ {handValue(state, player.uid)} माल</span>
              <span class="total">= {scoreOf(state, player.uid)}</span>
            </strong>
          </div>
        {/each}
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
          <img src={coinImg} alt="सिक्के" />{me.coins}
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

    {#if myOffer}
      <section class="panel offer">
        <h3>सौदे का प्रस्ताव</h3>
        <p>{state.players.find((p) => p.uid === myOffer.fromUid)?.name} चाहते हैं आपका <strong>{KIND_NAMES[myOffer.wantKind]}</strong>।</p>
        <p>बदले में: {myOffer.giveCards.length} कार्ड</p>
        <div class="row">
          <button disabled={busy} onclick={acceptOffer}>स्वीकार</button>
          <button class="secondary" disabled={busy} onclick={declineOffer}>ठुकराएँ</button>
        </div>
      </section>
    {/if}

    <section class="panel">
      <h2>बाज़ार</h2>
      <div class="gaddi" aria-hidden="true"></div>
      {#key state.round}
      <div class="bazaar">
        {#each state.bazaar as card, i (card.id)}
          <button
            class="card"
            class:picked={picked.includes(card.id)}
            style={`--i:${i}`}
            disabled={busy || !myTurn}
            aria-pressed={picked.includes(card.id)}
            onclick={() => togglePick(card.id)}
          >
            <img src={`${assetBase}/components/${artFile(card.kind)}.webp`} alt="" />
            <span class="name">{KIND_NAMES[card.kind]}</span>
            {#if myTurn && holdsGhee && card.kind !== 'ghee'}
              <span
                class="ghee-tap"
                role="button"
                tabindex="0"
                title="घी से लें"
                onclick={(event) => { event.stopPropagation(); void barterOne(card.id); }}
                onkeydown={(event) => { if (event.key === 'Enter') { event.stopPropagation(); void barterOne(card.id); } }}
              >घी</span>
            {/if}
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
      {#if myTurn && holdsGhee}
        <p class="hint">{gheeCount} घी · कार्ड पर घी का निशान दबाएँ, वह कार्ड मिल जाएगा</p>
      {/if}
      {#if myTurn}
        <div class="buybar">
          <span>{picked.length} चुने · {pickTotal} सिक्के</span>
          <button disabled={busy || picked.length === 0 || !canAfford} onclick={buyPicked}>
            {canAfford ? 'खरीदें' : 'सिक्के कम हैं'}
          </button>
        </div>
      {/if}
    </section>

    <section class="cols">
      <div class="panel">
        <h2>आपका हाथ</h2>
        {#if !me || me.hand.length === 0}<p class="wait">कोई कार्ड नहीं</p>{/if}
        {#each handByKind() as group (group.kind)}
          <div class="hand-row">
            <span class="hand-cards">
              {#each group.cards as card (card.id)}
                <button
                  class="mini-btn"
                  class:selling={selling.includes(card.id)}
                  class:selling-out={sellingOut.includes(card.id)}
                  class:flip={flipping.includes(card.id)}
                  disabled={busy || !myTurn}
                  aria-pressed={selling.includes(card.id)}
                  aria-label={`${KIND_NAMES[card.kind]} चुनें`}
                  onclick={() => toggleSell(card)}
                >
                  <img class="mini" src={cardImg(card.kind)} alt="" />
                </button>
              {/each}
            </span>
            <span class="hand-label">{KIND_NAMES[group.kind]} × {group.cards.length}</span>
          </div>
        {/each}
        {#if myTurn && selling.length > 0}
          <div class="buybar">
            <span>{selling.length} बेचने के लिए चुने</span>
            <button disabled={busy} onclick={sellSelected}>बेचें</button>
          </div>
        {/if}
      </div>

      <div class="panel">
        <h2>बाकी व्यापारी</h2>
        {#each others as player (player.uid)}
          <div class="hand-row">
            <span>{player.name}</span>
            <span class="stats">
              <span class="stat"><img src={coinImg} alt="सिक्के" />{player.coins}</span>
              <span class="cards">{player.hand.length} कार्ड</span>
            </span>
          </div>
        {/each}
      </div>
    </section>

    <div class="cols">
    {#if myTurn && !state.offer}
      <section class="panel">
        <h2>सौदा</h2>
        <div class="row">
          <select bind:value={tradeTo}>
            <option value="">किससे?</option>
            {#each others as player (player.uid)}<option value={player.uid}>{player.name}</option>{/each}
          </select>
          <select bind:value={tradeWant}>
            {#each [...GOOD_ORDER, 'ghee'] as kind (kind)}<option value={kind}>{KIND_NAMES[kind]} चाहिए</option>{/each}
          </select>
        </div>
        <p class="hint">अपने कार्ड चुनें (एक या अधिक):</p>
        <div class="chips">
          {#each (me?.hand ?? []).filter((card) => card.kind !== 'ghee') as card (card.id)}
            <button class="chip" class:on={tradeGive.includes(card.id)} onclick={() => toggleGive(card.id)}>{KIND_NAMES[card.kind]}</button>
          {/each}
        </div>
        <div class="row">
          <button disabled={busy || !tradeTo || tradeGive.length === 0} onclick={sendOffer}>प्रस्ताव भेजें</button>
        </div>
      </section>
    {/if}

      <section class="panel">
        <h2>भाव</h2>
        <div class="bhaav-grid">
          {#each GOOD_ORDER as kind (kind)}
            {@const tier = priceTier(state, kind)}
            {@const price = priceOf(state, kind)}
            <div class="bhaav-item">
              <img src={cardImg(kind)} alt="" />
              <div>
                <strong>{KIND_NAMES[kind]}</strong>
                <span class="bhaav-price" class:cheap={tier === 0} class:dear={tier === 1}>{price} सिक्के</span>
                <span class="bhaav-tier" class:cheap={tier === 0} class:dear={tier === 1}>{tier === 0 ? 'भाव' : 'महँगा'}</span>
              </div>
            </div>
          {/each}
        </div>
      </section>
    </div>
    {/if}
  {/if}
  {#if roundBanner}
    <div class="round-banner" role="status">
      <strong>दौर {roundBanner.round}</strong>
      <span>{roundBanner.name ? `${roundBanner.name} की चाल` : 'खेल शुरू'}</span>
    </div>
  {/if}
</main>

<style>
  main { max-width: 68rem; margin: 0 auto; padding: 1rem; display: grid; gap: 0.8rem; }
  header { display: flex; align-items: center; gap: 0.8rem; flex-wrap: wrap; }
  h1 { font-family: var(--font-display); font-size: 1.3rem; margin: 0; }
  h2 { font-family: var(--font-display); font-size: 1.05rem; margin: 0 0 0.5rem; }
  .back { color: var(--ink); text-decoration: none; border: 1px solid var(--line); padding: 0.25rem 0.6rem; border-radius: 99rem; font-size: 0.85rem; }
  .status { font-size: 0.8rem; color: var(--bandhani); }
  .panel { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); padding: 0.8rem; box-shadow: var(--shadow); }
  .cols { display: grid; gap: 0.8rem; grid-template-columns: 1fr 1fr; }
  .bar { display: flex; gap: 1rem; flex-wrap: wrap; font-size: 0.9rem; padding: 0.5rem 0.8rem; background: var(--surface-soft); border-radius: var(--radius-sm); }
  .bar .mine { font-weight: 700; color: var(--bandhani); }
  .bazaar { display: grid; gap: 0.5rem; grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr)); }
  .card { display: grid; gap: 0.15rem; justify-items: center; padding: 0.4rem;
          border: 1px solid var(--line); border-radius: var(--radius-sm);
          background: var(--paper); color: var(--ink); cursor: pointer; }
  .card:disabled { opacity: 0.55; cursor: not-allowed; }
  .card img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 4px; }
  .card .name { font-size: 0.95rem; font-weight: 600; margin-top: 0.15rem; }
  .gaddi { height: 0.85rem; margin: 0 0 0.5rem; border-radius: 99rem;
           background:
             repeating-linear-gradient(90deg, #b3261e 0 6px, #8d1c16 6px 12px),
             #8d1c16;
           opacity: 0.75; box-shadow: inset 0 0 0 1px rgb(0 0 0 / 15%);
           animation: gaddi-roll 520ms ease-out both; }
  @keyframes gaddi-roll {
    from { transform: scaleX(0.2); opacity: 0; }
    to { transform: scaleX(1); opacity: 0.75; }
  }
  .bazaar .card { animation: deal-in 420ms cubic-bezier(0.2, 0.8, 0.25, 1) both;
                  animation-delay: calc(var(--i, 0) * 45ms); }
  @keyframes deal-in {
    from { opacity: 0; transform: translateY(-0.9rem) rotate(-4deg) scale(0.9); }
    to { opacity: 1; transform: translateY(0) rotate(0) scale(1); }
  }
  .ghee-tap { position: absolute; top: 0.25rem; inset-inline-end: 0.25rem;
              padding: 0.05rem 0.4rem; border-radius: 99rem;
              background: #ffdd84; color: #4a3000; font-size: 0.68rem; font-weight: 700;
              border: 1px solid #b98a1e; cursor: pointer; }
  .ghee-tap:hover { background: #ffe9a8; }
  .mini-btn.selling-out { animation: sell-out 320ms ease-in both; }
  @keyframes sell-out {
    from { transform: translateY(0) scale(1); opacity: 1; }
    to { transform: translateY(1.4rem) scale(0.7); opacity: 0; }
  }
  .card { position: relative; }
  .card .pair { display: inline-flex; align-items: center; gap: 0.2rem; font-size: 0.82rem; font-weight: 700; }
  .card .pair .cheap { color: #146c2e; }
  .card .pair .dear { color: #b3261e; }
  .card .pair .slash { opacity: 0.45; }
  .card .price { font-size: 0.9rem; font-weight: 700; }
  .card .price.cheap, .card .tier.cheap { color: #146c2e; }
  .card .price.dear,  .card .tier.dear  { color: #b3261e; }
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
  .offer { border-color: var(--bandhani); }
  .finish { border-color: var(--brass); }
  .honour { display: flex; align-items: center; gap: 0.9rem; margin: 0.6rem 0 0.9rem;
            padding: 0.8rem 1rem; border-radius: var(--radius);
            background: linear-gradient(180deg, #fff8e4, #fdf0cf);
            border: 1px solid var(--brass); }
  .honour img { width: 4.2rem; height: 4.2rem; object-fit: contain; flex: 0 0 auto;
                animation: seal-in 620ms cubic-bezier(0.2, 0.9, 0.25, 1) both; }
  .honour p { margin: 0; font-size: 1rem; line-height: 1.5; }
  @keyframes seal-in {
    from { transform: scale(0.4) rotate(-18deg); opacity: 0; }
    60% { transform: scale(1.08) rotate(4deg); opacity: 1; }
    to { transform: scale(1) rotate(0); opacity: 1; }
  }
  .finish h2 { font-size: 1.5rem; }
  .hand-row.winner { background: #fff6d9; border-radius: var(--radius-sm); padding-inline: 0.4rem; }
  .score-detail { display: inline-flex; align-items: center; gap: 0.45rem; flex-wrap: wrap; font-size: 0.85rem; }
  .score-detail .plus { opacity: 0.75; }
  .score-detail .total { font-size: 1.05rem; font-weight: 700; color: var(--bandhani); }
  .stat { display: inline-flex; align-items: center; gap: 0.3rem; }
  .stat img { width: 1.45rem; height: 1.45rem; border-radius: 50%; object-fit: cover; }
  .stats { display: inline-flex; align-items: center; gap: 0.7rem; }
  .cards { font-size: 0.8rem; opacity: 0.75; }
  .hand-cards { display: inline-flex; gap: 0.22rem; flex-wrap: wrap; perspective: 420px; }
  .mini { width: 2.05rem; height: 2.05rem; border-radius: 4px; object-fit: cover; border: 1px solid var(--line); }
  .mini.flip { animation: card-flip-in 820ms ease-in-out both; }
  .mini-btn { padding: 0; border: 0; background: transparent; cursor: pointer; line-height: 0; }
  .mini-btn.selling .mini { outline: 3px solid var(--bandhani); outline-offset: 1px; }
  .bhaav-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.5rem; }
  .bhaav-item { display: flex; gap: 0.45rem; align-items: center; padding: 0.45rem;
                border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--paper); }
  .bhaav-item img { width: 2.6rem; height: 2.6rem; border-radius: 4px; object-fit: cover; }
  .bhaav-item strong { display: block; font-size: 0.92rem; }
  .bhaav-price { display: block; font-size: 1.02rem; font-weight: 700; }
  .bhaav-tier { font-size: 0.75rem; }
  .bhaav-price.cheap, .bhaav-tier.cheap { color: #146c2e; }
  .bhaav-price.dear,  .bhaav-tier.dear  { color: #b3261e; }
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
                border-radius: 99rem; background: #fff2d6; border: 1px solid var(--brass);
                color: #7a4a00; font-size: 0.78rem; font-weight: 600;
                animation: dalal-in 1.8s ease-out both; }
  @keyframes dalal-in {
    0% { opacity: 0; transform: translateY(0.3rem); }
    12% { opacity: 1; transform: translateY(0); }
    80% { opacity: 1; }
    100% { opacity: 0; }
  }
  .coin-fly { position: absolute; left: 0.1rem; top: -0.15rem; font-weight: 700; font-size: 0.9rem;
              pointer-events: none; animation: coin-fly 1.1s ease-out both; }
  .coin-fly.plus { color: #146c2e; }
  .coin-fly.minus { color: #b3261e; }
  @keyframes coin-fly {
    0% { transform: translateY(0) scale(0.8); opacity: 0; }
    20% { opacity: 1; }
    100% { transform: translateY(-1.7rem) scale(1.1); opacity: 0; }
  }
  .hand-label { font-size: 0.8rem; opacity: 0.8; }
  @keyframes card-flip-in {
    0% { transform: rotateY(96deg) scale(0.82); opacity: 0; }
    55% { transform: rotateY(0deg) scale(1.04); opacity: 1; }
    100% { transform: rotateY(0deg) scale(1); opacity: 1; }
  }
  .mode-tag { font-size: 0.75rem; padding: 0.1rem 0.5rem; border-radius: 99rem;
              border: 1px solid var(--line); opacity: 0.8; }
  .rules-mini { width: min(38rem, 100%); margin: 1rem auto; padding: 0.9rem 1rem;
                background: #133c6c; color: #fff; border-radius: var(--radius);
                box-shadow: var(--shadow); text-align: center; }
  .rules-mini h2 { margin: 0 0 0.65rem; font-family: var(--font-display); font-size: 1.25rem; color: #ffdd84; }
  .rules-mini ul { margin: 0; padding: 0; list-style: none; display: grid;
                   grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr)); gap: 0.55rem; }
  .rules-mini li { display: flex; align-items: center; gap: 0.45rem; text-align: start;
                   font-size: 0.9rem; line-height: 1.35; }
  .rules-mini img { width: 1.9rem; height: 1.9rem; border-radius: 6px; object-fit: cover; flex: 0 0 auto; }
  .end-mode { display: grid; gap: 0.2rem; font-size: 0.82rem; margin: 0.4rem 0; }
  .card.picked { outline: 3px solid var(--bandhani); background: #fff2f7; }
  .buybar { display: flex; justify-content: space-between; align-items: center; gap: 0.6rem;
            margin-top: 0.6rem; padding-top: 0.6rem; border-top: 1px solid var(--line); font-size: 0.85rem; }
  @media (max-width: 640px) { .cols { grid-template-columns: 1fr; } }
</style>
