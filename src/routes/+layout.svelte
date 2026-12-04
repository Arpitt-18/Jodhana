<script lang="ts">
  import '@fontsource/mukta/400.css';
  import '@fontsource/mukta/600.css';
  import '@fontsource/tiro-devanagari-hindi/400.css';
  import { assets } from '$app/paths';
  import '../theme.css';

  // theme pehle hi lagao, taaki page load par flash na ho
  if (typeof document !== 'undefined') {
    try {
      if (localStorage.getItem('jodhana:theme') === 'dark') {
        document.documentElement.dataset.theme = 'dark';
      }
    } catch {
      /* private mode */
    }
  }

  let { children } = $props();
</script>

<svelte:head>
  <style>{`:root { --bg: url("${assets}/components/bg.webp"); }`}</style>
</svelte:head>

{@render children()}
