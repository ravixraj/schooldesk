<script lang="ts">
  import "./layout.css";
  import favicon from "#lib/assets/favicon.svg";
  import type { LayoutProps } from "./$types";
  import { ModeWatcher } from "mode-watcher";
  import { Toaster } from "#lib/components/ui/sonner/index.js";
  import { API_URL } from "$app/env/public";
  import geistLatin from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url";

  let { children }: LayoutProps = $props();
</script>

<svelte:head>
  <link rel="icon" href={favicon} />
  <link
    rel="preload"
    as="font"
    type="font/woff2"
    crossorigin="anonymous"
    href={geistLatin}
  />
  {#if !import.meta.env.DEV && API_URL}
    <link rel="preconnect" href={API_URL} crossorigin="anonymous" />
    <link rel="dns-prefetch" href={API_URL} />
  {/if}
</svelte:head>

<ModeWatcher defaultMode="system" />
<Toaster richColors closeButton position="top-right" />

{@render children()}
