<script lang="ts">
  import { onMount } from "svelte";
  import { client } from "#lib/api.js";
  import { auth } from "#lib/stores/auth.svelte.js";
  import * as Card from "#lib/components/ui/card/index.js";
  import * as Select from "#lib/components/ui/select/index.js";
  import { Button } from "#lib/components/ui/button/index.js";
  import { Spinner } from "#lib/components/ui/spinner/index.js";
  import IconUsersGroup from "@tabler/icons-svelte/icons/users-group";

  type Team = { id: string; name: string };

  let teams = $state<Team[]>([]);
  let selectedTeamId = $state("");
  let loading = $state(true);
  let error = $state("");

  async function loadTeams() {
    loading = true;
    error = "";
    try {
      const response = await client.api.team.all.$get();
      const result = await response.json();
      if (!result.success) {
        if (response.status === 401) auth.clearUser();
        throw new Error(result.message || "Could not load teams.");
      }
      teams = result.data.teams;
      selectedTeamId = teams[0]?.id ?? "";
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "Could not load teams.";
    } finally {
      loading = false;
    }
  }

  function selectTeam(value: string) {
    if (teams.some((team) => team.id === value)) selectedTeamId = value;
  }

  onMount(() => void loadTeams());
</script>

<main class="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
  <Card.Root>
    <Card.Header>
      <Card.Title class="flex items-center gap-2">
        <IconUsersGroup class="size-4 text-primary/70" aria-hidden="true" />
        Team attendance
      </Card.Title>
      <Card.Description>
        Choose a team in your school to view its attendance report.
      </Card.Description>
    </Card.Header>
    <Card.Content class="space-y-5">
      {#if loading}
        <div
          class="flex items-center gap-2 py-6 text-muted-foreground"
          role="status"
        >
          <Spinner class="size-5" /> Loading teams…
        </div>
      {:else if error}
        <div class="space-y-3 rounded-lg border p-4" role="alert">
          <p>{error}</p>
          <Button variant="outline" onclick={() => void loadTeams()}>
            Try again
          </Button>
        </div>
      {:else if !teams.length}
        <p class="rounded-lg border p-4 text-sm text-muted-foreground">
          No teams are available in your school.
        </p>
      {:else}
        <div class="max-w-md space-y-2">
          <label for="principal-attendance-team" class="text-sm font-medium">
            Team
          </label>
          <Select.Root
            type="single"
            value={selectedTeamId}
            onValueChange={selectTeam}
          >
            <Select.Trigger
              id="principal-attendance-team"
              class="min-h-11 w-full"
            >
              {teams.find((team) => team.id === selectedTeamId)?.name ??
                "Choose a team"}
            </Select.Trigger>
            <Select.Content>
              <Select.Group>
                {#each teams as team (team.id)}
                  <Select.Item value={team.id} label={team.name}>
                    {team.name}
                  </Select.Item>
                {/each}
              </Select.Group>
            </Select.Content>
          </Select.Root>
          <p class="text-xs text-muted-foreground">Team ID: {selectedTeamId}</p>
        </div>
      {/if}
    </Card.Content>
  </Card.Root>
</main>
