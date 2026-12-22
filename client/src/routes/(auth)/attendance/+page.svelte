<script lang="ts">
  import * as ToggleGroup from "#lib/components/ui/toggle-group/index.js";
  import { Spinner } from "#lib/components/ui/spinner/index.js";
  import { auth } from "#lib/stores/auth.svelte.js";

  type View = "mark" | "mine";

  const isTeacher = $derived(auth.user?.role === "TEACHER");
  const isPrincipal = $derived(auth.user?.role === "PRINCIPAL");
  let view = $state<View>("mark");

  // Load only the component needed by the current role/view.
  const activeView = $derived(
    isTeacher || isPrincipal
      ? view === "mark"
        ? import("#lib/components/MarkAttendance.svelte")
        : isPrincipal
          ? import("#lib/components/PrincipalAttendance.svelte")
          : import("#lib/components/ShowAttendance.svelte")
      : auth.user?.role === "STUDENT"
        ? import("#lib/components/ShowAttendance.svelte")
        : null,
  );
</script>

<svelte:head>
  <title>Attendance</title>
  <meta name="description" content="Track your attendance." />
</svelte:head>

{#if isTeacher || isPrincipal}
  <ToggleGroup.Root
    type="single"
    value={view}
    onValueChange={(value) => {
      if (value === "mark" || value === "mine") view = value;
    }}
    variant="outline"
    class="mx-auto w-full max-w-md"
  >
    <ToggleGroup.Item value="mark" class="min-h-11 flex-1 px-4">
      Mark attendance
    </ToggleGroup.Item>
    <ToggleGroup.Item value="mine" class="min-h-11 flex-1 px-4">
      {isPrincipal ? "Show attendance" : "My attendance"}
    </ToggleGroup.Item>
  </ToggleGroup.Root>
{/if}

{#if activeView}
  {#await activeView}
    <div
      class="flex flex-1 items-center justify-center text-muted-foreground"
      role="status"
      aria-label="Loading attendance"
    >
      <Spinner class="size-6" />
    </div>
  {:then { default: Component }}
    <Component />
  {:catch}
    <p role="alert" class="text-sm text-destructive">
      Could not load attendance. Refresh the page to try again.
    </p>
  {/await}
{/if}
