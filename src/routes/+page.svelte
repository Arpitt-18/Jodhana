<script lang="ts">
  import { goto } from '$app/navigation';
  import { assets as assetBase } from '$app/paths';
  import { MODE_NAMES } from '$lib/config';
  import { isRoomCode, normalizeRoomCode } from '$lib/room-code';

  let displayName = $state('');
  let codeInput = $state('');

  const ready = $derived(displayName.trim().length > 0);
  const canJoin = $derived(ready && isRoomCode(normalizeRoomCode(codeInput)));

  function createGame() {
    if (!ready) return;
    goto(`multi?new=1&name=${encodeURIComponent(displayName.trim())}`);
  }

  function joinGame() {
    if (!canJoin) return;
    const code = normalizeRoomCode(codeInput);
    goto(`multi?gameId=${code}&name=${encodeURIComponent(displayName.trim())}`);
  }
</script>

<svelte:head>
  <title>{MODE_NAMES.bazaar}</title>
</svelte:head>

<main style={`--bg: url("${assetBase}/components/bg.webp")`}>
  <section class="hero">
    <p class="eyebrow">मारवाड़ का खुला बाज़ार</p>
    <img class="hero-card" src={`${assetBase}/components/card-back.webp`} alt="" />
    <h1>{MODE_NAMES.bazaar}</h1>
    <p class="lede">सस्ता खरीदें, महँगा बेचें, और बारह दौर के बाद सबसे ज़्यादा सिक्कों के साथ उठें।</p>

    <label>
      आपका नाम
      <input
        bind:value={displayName}
        maxlength="16"
        autocomplete="nickname"
        placeholder="नाम लिखें"
      />
    </label>

    <button type="button" disabled={!ready} onclick={createGame}>नया खेल बनाएँ</button>
    <span class="hint">पाँच अक्षरों का गेम कोड बनता है।</span>

    <div class="split"><span>या</span></div>

    <label>
      पाँच अक्षरों का गेम कोड
      <input
        bind:value={codeInput}
        maxlength="5"
        minlength="5"
        pattern="[A-Za-z]{5}"
        autocomplete="off"
        placeholder="ABCDE"
      />
    </label>
    <button class="secondary" type="button" disabled={!canJoin} onclick={joinGame}>
      खेल में शामिल हों
    </button>
  </section>
</main>

<style>
  main {
    display: grid;
    place-items: center;
    min-height: 100dvh;
    padding: 1.2rem;
    background:
      linear-gradient(rgb(234 240 248 / 55%), rgb(234 240 248 / 55%)),
      var(--bg) center / cover no-repeat;
  }

  .hero {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    width: min(30rem, 100%);
    padding: clamp(1.4rem, 5vw, 2.4rem);
    border: 1px solid rgb(30 63 102 / 18%);
    border-radius: 1.6rem;
    background: rgb(248 251 255 / 95%);
    box-shadow: 0 1.5rem 4rem rgb(30 63 102 / 16%);
    text-align: center;
  }

  .hero-card {
    display: block;
    align-self: center;
    width: min(13rem, 62%);
    height: auto;
    margin: 0.15rem auto 0.35rem;
    border-radius: 1rem;
    box-shadow: 0 0.8rem 2rem rgb(30 63 102 / 28%);
  }

  .eyebrow {
    margin: 0;
    color: var(--danger);
    font-size: 0.78rem;
    font-weight: 600;
    letter-spacing: 0.16em;
    text-transform: uppercase;
  }

  h1 {
    margin: 0;
    font-family: var(--font-display);
    font-size: clamp(1.9rem, 6vw, 2.6rem);
    line-height: 1.1;
  }

  .lede {
    margin: 0 0 0.4rem;
    font-size: 0.92rem;
    opacity: 0.8;
    line-height: 1.5;
  }

  label {
    display: grid;
    gap: 0.25rem;
    text-align: start;
    font-size: 0.82rem;
    font-weight: 600;
  }

  input {
    padding: 0.6rem 0.75rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--ink);
    font: inherit;
  }

  input:focus-visible {
    outline: 2px solid var(--brass);
    outline-offset: 1px;
  }

  button {
    padding: 0.65rem 1rem;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: var(--indigo);
    color: #fff;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }

  button.secondary {
    background: var(--paper);
    color: var(--ink);
    border-color: var(--line);
  }

  button:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .hint {
    font-size: 0.74rem;
    opacity: 0.65;
  }

  .split {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    margin: 0.5rem 0;
    font-size: 0.78rem;
    opacity: 0.6;
  }

  .split::before,
  .split::after {
    content: '';
    flex: 1;
    height: 1px;
    background: var(--line);
  }
</style>
