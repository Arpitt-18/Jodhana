<script lang="ts">
  import '@fontsource/mukta/400.css';
  import '@fontsource/mukta/600.css';
  import '@fontsource/tiro-devanagari-hindi/400.css';
  import { assets } from '$app/paths';
  import '../theme.css';

  let { children } = $props();
</script>

<svelte:head>
  <style>{`:root { --bg: url("${assets}/components/bg.webp"); }`}</style>
</svelte:head>

{@render children()}
