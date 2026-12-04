<script lang="ts">
  import { Spinner } from "#lib/components/ui/spinner/index.js";
  import { auth } from "#lib/stores/auth.svelte.js";

  const canApply = $derived(
    auth.user?.role === "STUDENT" || auth.user?.role === "TEACHER",
  );
  const isPrincipal = $derived(auth.user?.role === "PRINCIPAL");

  // Load only the leave view the current role needs.
  const activeView = $derived(
    isPrincipal
      ? import("#lib/components/PrincipalLeaveRequests.svelte")
      : canApply
        ? import("#lib/components/MyLeaveRequests.svelte")
        : null,
  );
</script>

<svelte:head>
  <title>Leave</title>
  <meta name="description" content="Manage your leave requests." />
</svelte:head>

<main
  class="mx-auto flex min-h-dvh w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10 lg:px-8"
>
  {#if activeView}
    {#await activeView}
      <div
        class="flex flex-1 items-center justify-center text-muted-foreground"
        role="status"
        aria-label="Loading leave requests"
      >
        <Spinner class="size-6" />
      </div>
    {:then { default: Component }}
      <Component />
    {:catch}
      <p role="alert" class="text-sm">
        Could not load leave requests. Refresh the page to try again.
      </p>
    {/await}
  {/if}
</main>
