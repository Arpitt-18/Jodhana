<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { assets as assetBase } from '$app/paths';
  import { MODE_NAMES } from '$lib/config';
  import { arm, isMuted, startHome, stopHome, toggleMuted } from '$lib/sound';
  import { isRoomCode, normalizeRoomCode } from '$lib/room-code';

  let dark = $state(false);
  let muted = $state(false);

  onMount(() => {
    dark = document.documentElement.dataset.theme === 'dark';
    muted = isMuted();

    // the browser won't let us make a sound until the visitor touches the page
    const start = () => {
      arm();
      startHome();
      window.removeEventListener('pointerdown', start);
      window.removeEventListener('keydown', start);
    };
    window.addEventListener('pointerdown', start, { once: true });
    window.addEventListener('keydown', start, { once: true });
  });

  // the music belongs to this page only
  onDestroy(stopHome);

  function toggleSound() {
    muted = toggleMuted();
    if (!muted) startHome();
  }

  function toggleTheme() {
    dark = !dark;
    if (dark) document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
    try {
      localStorage.setItem('jodhana:theme', dark ? 'dark' : 'light');
    } catch {
      /* private mode - theme just won't persist */
    }
  }

  // जोधाणा बाज़ार नियम-पुस्तिका का लिंक यहाँ डालें
  const RULES_PDF = '';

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

<button class="theme-toggle sound" type="button" aria-pressed={muted} onclick={toggleSound}>
  {muted ? '🔇' : '🔊'}
</button>

<button
  class="theme-toggle"
  type="button"
  aria-pressed={dark}
  aria-label={dark ? 'उजला मोड' : 'गहरा मोड'}
  onclick={toggleTheme}
>
  {dark ? '☀ उजला' : '☾ गहरा'}
</button>

<main>
  <section class="hero">
    <p class="eyebrow">मारवाड़ का खुला बाज़ार</p>
    <img class="hero-card" src={`${assetBase}/components/card-back.webp`} alt="" />
    <h1>{MODE_NAMES.bazaar}</h1>
    <p class="lede">सस्ता खरीदें, महँगा बेचें, और बारह दौर के बाद सबसे ज़्यादा मोहरों के साथ उठें।</p>

    <a
      class="rules-link"
      href={RULES_PDF || undefined}
      aria-disabled={!RULES_PDF}
      title="नियम-पुस्तिका (PDF)"
    >नियम-पुस्तिका देखो (PDF)</a>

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
    <footer class="credit">
  Made with <a href="https://sarvam.ai" target="_blank" rel="noreferrer">Sarvam AI</a>
  by <a href="https://aankhepoetry.in" target="_blank" rel="noreferrer">Aankhe</a>
  (aankhepoetry.in)
</footer>
  </section>
</main>

<style>
  main {
    display: grid;
    place-items: center;
    min-height: 100dvh;
    padding: 1.2rem;
  }

  .hero {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    width: min(29rem, 100%);
    padding: clamp(1.4rem, 5vw, 2.4rem);
    border: 1px solid rgb(255 221 132 / 22%);
    border-radius: 1.6rem;
    background: #133c6c;
    color: #ffdd84;
    box-shadow: var(--shadow-lg);
    text-align: center;
  }

  /* the intro card has its own fixed colours, light or dark theme */
  .hero h1,
  .hero .lede,
  .hero label,
  .hero .hint { color: #ffdd84; }
  .hero .eyebrow { color: #ffdd84; opacity: 0.75; }
  .hero input {
    background: #0f2f57;
    border-color: rgb(255 221 132 / 30%);
    color: #ffdd84;
  }
  .hero input::placeholder { color: rgb(255 221 132 / 55%); }
  .hero button,
  .hero button.secondary {
    background: #234a79;
    color: #ffdd84;
    border-color: rgb(255 221 132 / 25%);
  }
  .hero .rules-link {
    background: rgb(255 221 132 / 12%);
    border-color: #ffdd84;
    color: #ffdd84;
  }
  .hero .rules-link:hover { background: rgb(255 221 132 / 22%); }
  .hero .split::before,
  .hero .split::after { background: rgb(255 221 132 / 25%); }
  .hero .credit { color: #ffdd84; }

  .theme-toggle {
    position: fixed;
    top: 1rem;
    inset-inline-end: 1rem;
    z-index: 10;
    padding: 0.45rem 0.9rem;
    border: 1px solid var(--line);
    border-radius: 99rem;
    background: var(--surface-soft);
    color: var(--ink);
    font: inherit;
    font-size: 0.85rem;
    font-weight: 600;
    cursor: pointer;
    backdrop-filter: blur(6px);
  }

  .rules-link {
    display: inline-block;
    margin: 0.2rem 0 0.5rem;
    padding: 0.45rem 0.9rem;
    border-radius: 99rem;
    border: 1px dashed var(--brass);
    background: rgb(201 162 39 / 10%);
    color: var(--ink);
    text-decoration: none;
    font-size: 0.88rem;
    font-weight: 600;
  }
  .rules-link:hover { background: rgb(201 162 39 / 20%); }
  .rules-link[aria-disabled='true'] { opacity: 0.55; pointer-events: none; }
  .theme-toggle.sound { inset-inline-end: 1rem; padding: 0.45rem 0.7rem; }
  .theme-toggle:hover {
    border-color: var(--brass);
  }

  .credit {
    margin: 0.9rem 0 0;
    font-size: 0.78rem;
    opacity: 0.7;
    text-align: center;
  }
  .credit a { color: inherit; text-decoration: underline; text-underline-offset: 2px; }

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
