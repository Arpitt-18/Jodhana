<script lang="ts">
  import { MODE_NAMES } from '$lib/config';
</script>

<svelte:head>
  <title>धन्यवाद · {MODE_NAMES.bazaar}</title>
</svelte:head>

<main>
  <header>
    <a class="back" href=".">← मुख्य पृष्ठ</a>
    <h1>धन्यवाद</h1>
  </header>

  <section class="panel">
    <p class="lead">
      जोधाणा बाज़ार कई लोगों के काम और भरोसे पर खड़ा है। यहाँ उन सबका नाम है जिनका
      एहसान इस खेल पर है।
    </p>

    <h2>जिन खेलों से प्रेरणा मिली</h2>
    <p>
      इस खेल का बाज़ार और ताश का तरीक़ा <strong>Jaipur</strong> से प्रेरित है, जिसे
      <strong>Sébastien Pauchon</strong> ने बनाया और <strong>Space Cowboys</strong> ने
      छापा। उनके खेल के नियमों से हमने सीखा; उनका कोई चित्र, लोगो या नियम-पुस्तिका का
      पाठ यहाँ नहीं है। "Jaipur" उनका ट्रेडमार्क है, और यह खेल उनसे कोई संबंध नहीं रखता।
    </p>

    <h2>जिस कोड पर यह खेल बना</h2>
    <p>
      यह परियोजना <strong>anicolao/jaipur</strong> से शुरू हुई, जिसे <strong>Alex
      Nicolaou</strong> ने लिखा और GNU GPL-3.0 लाइसेंस के अंतर्गत छोड़ा। घटना-आधारित
      ढाँचा, रिड्यूसर, रूम का तंत्र और बाज़ार की स्क्रीनें उसी काम से आई हैं।
      पूरा लाइसेंस <code>LICENSE</code> में है और बदलाव <code>NOTICE.md</code> में।
    </p>
    <p class="links">
      <a href="https://github.com/anicolao/jaipur" target="_blank" rel="noreferrer">
        github.com/anicolao/jaipur
      </a>
    </p>

    <h2>गाने और आवाज़ें</h2>
    <ul class="credits">
      <li>
        <strong>मुख्य पृष्ठ का गीत</strong> - "Indians singing in Pushkar"
        (freesound_community, freesound.org)
      </li>
      <li><strong>मेला</strong> - "Indian Nights Stinger" by kaazoom (Pixabay)</li>
      <li><strong>लिफ़ाफ़ा</strong> - "Dhol Beats" by misterminocha (Pixabay)</li>
      <li><strong>मंदी</strong> - "Indian Beats 3" by pankajsethjmt (Pixabay)</li>
      <li>
        <strong>चोरी</strong> - "Indian Temple Bell" (freesound_community, freesound.org)
      </li>
      <li>
        <strong>कार्ड, घी, मोहरे, बज़र और जीत की आवाज़ें</strong> - इसी परियोजना के लिए
        <code>scripts/make_sounds.py</code> से बनी हैं, कोई बाहरी सैंपल नहीं।
      </li>
    </ul>

    <h2>अक्षर और औज़ार</h2>
    <ul class="credits">
      <li><strong>Mukta</strong> और <strong>Tiro Devanagari Hindi</strong> - @fontsource</li>
      <li><strong>SvelteKit</strong> और <strong>Firebase</strong> - जिस पर खेल चलता है</li>
      <li>
        <strong>Sarvam AI</strong> - इस खेल को बनाने में साथ दिया
        (<a href="https://sarvam.ai" target="_blank" rel="noreferrer">sarvam.ai</a>)
      </li>
      <li>
        <strong>Aankhe</strong> - लेखक
        (<a href="https://aankhepoetry.in" target="_blank" rel="noreferrer">aankhepoetry.in</a>)
      </li>
    </ul>

    <h2>लाइसेंस</h2>
    <p>
      यह खेल GNU GPL-3.0 के अंतर्गत है। जो कोड <strong>anicolao/jaipur</strong> से आया
      वह उसी लाइसेंस पर रहता है, और जोधाणा बाज़ार का अपना कोड भी उसी पर छोड़ा गया है।
      पूरा विवरण <code>NOTICE.md</code> और <code>LICENSE</code> में पढ़ें।
    </p>

    <p class="thanks">धन्यवाद। - आँखें</p>
  </section>
</main>

<style>
  main {
    max-width: 44rem;
    margin: 0 auto;
    padding: 1.1rem;
    display: grid;
    gap: 0.9rem;
    font-size: 1.02rem;
  }

  header {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    flex-wrap: wrap;
  }

  h1 {
    font-family: var(--font-display);
    font-size: 1.5rem;
    margin: 0;
  }

  .back {
    color: var(--ink);
    text-decoration: none;
    border: 1px solid var(--line);
    padding: 0.25rem 0.6rem;
    border-radius: 99rem;
    font-size: 0.85rem;
  }

  .panel {
    display: grid;
    gap: 0.6rem;
    padding: clamp(1.1rem, 4vw, 1.8rem);
    border: 1px solid var(--line);
    border-radius: 1.2rem;
    background: var(--surface-soft);
    box-shadow: var(--shadow-lg);
    line-height: 1.75;
  }

  .lead {
    margin: 0 0 0.3rem;
    font-size: 1.05rem;
  }

  h2 {
    margin: 0.9rem 0 0.1rem;
    font-family: var(--font-display);
    font-size: 1.15rem;
  }

  p {
    margin: 0;
  }

  a {
    color: var(--indigo);
  }

  .credits {
    margin: 0;
    padding-inline-start: 1.2rem;
    display: grid;
    gap: 0.35rem;
  }

  .links {
    font-size: 0.92rem;
  }

  code {
    font-size: 0.9em;
    padding: 0.05rem 0.3rem;
    border-radius: 4px;
    background: rgb(30 63 102 / 10%);
  }

  .thanks {
    margin-top: 0.9rem;
    text-align: end;
    font-family: var(--font-display);
    font-size: 1.1rem;
  }

  :global(:root[data-theme='dark']) a {
    color: #9fc3ff;
  }
</style>
