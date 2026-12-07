<script lang="ts">
  import * as ToggleGroup from "#lib/components/ui/toggle-group/index.js";
  import { Spinner } from "#lib/components/ui/spinner/index.js";
  import { auth } from "#lib/stores/auth.svelte.js";

  type View = "mark" | "mine";

  const isTeacher = $derived(auth.user?.role === "TEACHER");
  const isStudent = $derived(auth.user?.role === "STUDENT");
  const isPrincipal = $derived(auth.user?.role === "PRINCIPAL");
  let view = $state<View>("mark");

  function changeView(value: string | undefined) {
    if (value === "mark" || value === "mine") view = value;
  }

  // Only the component needed by the current role/view is downloaded.
  const activeView = $derived(
    isTeacher || isPrincipal
      ? view === "mark"
        ? import("#lib/components/MarkAttendance.svelte")
        : isPrincipal
          ? import("#lib/components/PrincipalAttendance.svelte")
          : import("#lib/components/ShowAttendance.svelte")
      : isStudent
        ? import("#lib/components/ShowAttendance.svelte")
        : null,
  );
</script>

<svelte:head>
  <title>Attendance</title>
  <meta name="description" content="Track your attendance." />
</svelte:head>

{#if isTeacher || isPrincipal}
  <div
    class="mx-auto flex w-full max-w-6xl justify-center px-4 pt-6 sm:px-6 lg:px-8"
  >
    <ToggleGroup.Root
      type="single"
      value={view}
      onValueChange={changeView}
      variant="outline"
      class="w-full max-w-md"
    >
      <ToggleGroup.Item value="mark" class="min-h-11 flex-1 px-4">
        Mark attendance
      </ToggleGroup.Item>
      <ToggleGroup.Item value="mine" class="min-h-11 flex-1 px-4">
        {isPrincipal ? "Show attendance" : "My attendance"}
      </ToggleGroup.Item>
    </ToggleGroup.Root>
  </div>
{/if}

{#if activeView}
  {#await activeView}
    <div
      class="mx-auto flex min-h-dvh w-full max-w-6xl items-center justify-center px-4 text-muted-foreground"
      role="status"
      aria-label="Loading attendance"
    >
      <Spinner class="size-6" />
    </div>
  {:then { default: Component }}
    <Component />
  {:catch}
    <p role="alert" class="mx-auto max-w-6xl px-4 py-6 text-sm">
      Could not load attendance. Refresh the page to try again.
    </p>
  {/await}
{/if}
