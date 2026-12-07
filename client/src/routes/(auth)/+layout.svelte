<script lang="ts">
  import type { LayoutProps } from "./$types";
  import { onDestroy, onMount } from "svelte";
  import { afterNavigate, goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { Button } from "#lib/components/ui/button/index.js";
  import { Spinner } from "#lib/components/ui/spinner/index.js";
  import { auth, onSignedOut } from "#lib/stores/auth.svelte.js";
  import { Dock, DockIcon } from "#lib/components/ui/dock/index.js";
  import { Tooltip } from "bits-ui";
  import {
    IconUser,
    IconHome,
    IconCalendarCheck,
    IconCalendarMinus,
    IconSchool,
    IconClipboardList,
    IconReceipt,
  } from "@tabler/icons-svelte";

  let { children }: LayoutProps = $props();

  const pathname = $derived(page.url.pathname);

  let sessionPromise = $state<Promise<void> | null>(null);
  let checkingSession = $state(false);

  function redirectTarget(path: string): string | null {
    // On a full page load the store starts empty even when a valid cookie
    // exists. Do not decide the user is signed out until /auth/me has settled.
    if (checkingSession || auth.loading) return null;

    const user = auth.user;
    if (!user) return resolve("/");
    if (path === "/admin" && user.role !== "ADMIN") {
      return resolve("/(auth)/profile");
    }
    return null;
  }

  function followRedirect(path: string) {
    const target = redirectTarget(path);
    if (target) void goto(target, { replace: true });
  }

  function startAuthCheck() {
    if (checkingSession) return;
    checkingSession = true;
    sessionPromise = auth
      .checkAuth()
      .then(() => {
        checkingSession = false;
        // clearUser() already redirected if there is no valid session.
        if (auth.user) followRedirect(page.url.pathname);
      })
      .catch(() => {
        checkingSession = false;
      });
  }

  afterNavigate(() => {
    if (sessionPromise) followRedirect(page.url.pathname);
  });

  onMount(() => {
    onSignedOut(() => void goto(resolve("/"), { replace: true }));

    if (auth.loading) startAuthCheck();
    else sessionPromise = Promise.resolve();
  });

  onDestroy(() => onSignedOut(null));
</script>

{#snippet loading()}
  <div
    class="flex min-h-svh items-center justify-center"
    role="status"
    aria-label="Loading"
  >
    <Spinner class="size-6" />
  </div>
{/snippet}

{#snippet dockLink(
  href: string,
  label: string,
  Icon: typeof IconUser,
  current: boolean,
)}
  <DockIcon>
    <Tooltip.Root>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            {href}
            variant="ghost"
            size="icon"
            aria-label={label}
            aria-current={current ? "page" : undefined}
            class="size-full rounded-full text-muted-foreground aria-[current=page]:bg-secondary aria-[current=page]:text-primary"
          >
            <Icon aria-hidden="true" class="size-5" stroke={1.75} />
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side="top"
          sideOffset={10}
          class="z-50 rounded-md border bg-popover px-2.5 py-1.5 text-xs font-medium text-popover-foreground shadow-md"
        >
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  </DockIcon>
{/snippet}

{#if sessionPromise}
  {#await sessionPromise}
    {@render loading()}
  {:then}
    {#if auth.user}
      {@render children()}
      <div
        class="h-[calc(5rem+env(safe-area-inset-bottom))]"
        aria-hidden="true"
      ></div>
      <div
        class="pointer-events-none fixed inset-x-3 bottom-[calc(.75rem+env(safe-area-inset-bottom))] z-30 flex justify-center"
      >
        <div class="pointer-events-auto max-w-full">
          <Tooltip.Provider delayDuration={200}>
            <Dock aria-label="App navigation" iconSize={44}>
              {@render dockLink(
                resolve("/(auth)/home"),
                "Home",
                IconHome,
                pathname === "/home",
              )}
              {#if auth.user.role === "TEACHER" || auth.user.role === "STUDENT" || auth.user.role === "PRINCIPAL"}
                {@render dockLink(
                  resolve("/(auth)/attendance"),
                  "Attendance",
                  IconCalendarCheck,
                  pathname === "/attendance",
                )}
              {/if}
              {#if auth.user.role === "STUDENT" || auth.user.role === "TEACHER"}
                {@render dockLink(
                  resolve("/(auth)/leave"),
                  "Leave",
                  IconCalendarMinus,
                  pathname === "/leave",
                )}
              {/if}
              {#if auth.user.role === "PRINCIPAL"}
                {@render dockLink(
                  resolve("/(auth)/leave"),
                  "Leave requests",
                  IconClipboardList,
                  pathname === "/leave",
                )}
              {/if}
              {#if auth.user.role === "STUDENT" || auth.user.role === "PRINCIPAL"}
                {@render dockLink(
                  resolve("/(auth)/fees"),
                  "Fees",
                  IconReceipt,
                  pathname === "/fees",
                )}
              {/if}
              {#if auth.user.role === "ADMIN"}
                {@render dockLink(
                  resolve("/(auth)/admin"),
                  "Admin workspace",
                  IconSchool,
                  pathname === "/admin",
                )}
              {/if}
              {@render dockLink(
                resolve("/(auth)/profile"),
                "Profile",
                IconUser,
                pathname === "/profile" && !page.url.hash,
              )}
            </Dock>
          </Tooltip.Provider>
        </div>
      </div>
    {:else}
      {@render loading()}
    {/if}
  {:catch}
    <div class="flex min-h-svh items-center justify-center p-4" role="alert">
      <div class="space-y-3 text-center">
        <p class="text-sm">Could not check your session.</p>
        <Button variant="outline" onclick={startAuthCheck}>Try again</Button>
      </div>
    </div>
  {/await}
{:else}
  {@render loading()}
{/if}
