<script lang="ts">
  import { onMount } from "svelte";
  import { client } from "#lib/api.js";
  import { auth } from "#lib/stores/auth.svelte.js";
  import { schoolDate } from "#lib/validation.js";
  import * as Card from "#lib/components/ui/card/index.js";
  import * as Select from "#lib/components/ui/select/index.js";
  import { Button } from "#lib/components/ui/button/index.js";
  import { Spinner } from "#lib/components/ui/spinner/index.js";
  import IconUsersGroup from "@tabler/icons-svelte/icons/users-group";
  import IconCalendarCheck from "@tabler/icons-svelte/icons/calendar-check";

  type Team = { id: string; name: string };

  let teams = $state<Team[]>([]);
  let selectedTeamId = $state("");
  let loading = $state(true);
  let reportLoading = $state(false);
  let error = $state("");
  let reportError = $state("");
  let date = $state(auth.schoolDate || schoolDate());
  let report = $state<{
    team: Team;
    summary: { present: number; absent: number; leave: number };
    absentStudents: { id: string; name: string; email: string }[];
  } | null>(null);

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
      if (selectedTeamId) await loadReport(selectedTeamId, date);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "Could not load teams.";
    } finally {
      loading = false;
    }
  }

  function selectTeam(value: string) {
    if (!teams.some((team) => team.id === value)) return;
    selectedTeamId = value;
    void loadReport(value, date);
  }

  async function loadReport(teamid: string, reportDate: string) {
    reportLoading = true;
    reportError = "";
    try {
      const response = await client.api.attendance.team.$get({
        query: { teamid, date: reportDate },
      });
      const result = await response.json();
      if (!result.success) {
        if (response.status === 401) auth.clearUser();
        throw new Error(result.message || "Could not load attendance.");
      }
      report = result.data;
    } catch (cause) {
      report = null;
      reportError =
        cause instanceof Error ? cause.message : "Could not load attendance.";
    } finally {
      reportLoading = false;
    }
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
        <div class="max-w-md space-y-2">
          <label for="principal-attendance-date" class="text-sm font-medium"
            >Date</label
          >
          <input
            id="principal-attendance-date"
            type="date"
            class="h-11 w-full rounded-md border bg-background px-3 text-sm"
            max={auth.schoolDate || schoolDate()}
            bind:value={date}
            onchange={() => void loadReport(selectedTeamId, date)}
          />
        </div>

        {#if reportLoading}
          <div
            class="flex items-center gap-2 py-6 text-muted-foreground"
            role="status"
          >
            <Spinner class="size-5" /> Loading attendance…
          </div>
        {:else if reportError}
          <div class="space-y-3 rounded-lg border p-4" role="alert">
            <p>{reportError}</p>
            <Button
              variant="outline"
              onclick={() => void loadReport(selectedTeamId, date)}
            >
              Try again
            </Button>
          </div>
        {:else if report}
          <section
            class="grid grid-cols-1 gap-3 sm:grid-cols-3"
            aria-label="Attendance summary"
          >
            {#each [{ key: "present", label: "Present" }, { key: "absent", label: "Absent" }, { key: "leave", label: "Leave" }] as item (item.key)}
              <div class="rounded-lg border bg-muted/20 p-4">
                <p class="text-sm text-muted-foreground">{item.label}</p>
                <p class="mt-1 text-3xl font-semibold tabular-nums">
                  {report.summary[item.key as "present" | "absent" | "leave"]}
                </p>
              </div>
            {/each}
          </section>

          <section class="space-y-3">
            <h2 class="flex items-center gap-2 text-base font-semibold">
              <IconCalendarCheck class="size-4" aria-hidden="true" />
              Absent students
            </h2>
            {#if report.absentStudents.length}
              <ul
                class="divide-y rounded-lg border"
                aria-label="Absent students"
              >
                {#each report.absentStudents as student (student.id)}
                  <li
                    class="flex flex-col gap-1 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <span class="font-medium">{student.name}</span>
                    <span class="text-sm text-muted-foreground"
                      >{student.email}</span
                    >
                  </li>
                {/each}
              </ul>
            {:else}
              <p class="rounded-lg border p-4 text-sm text-muted-foreground">
                No absent students recorded for this date.
              </p>
            {/if}
          </section>
        {/if}
      {/if}
    </Card.Content>
  </Card.Root>
</main>
