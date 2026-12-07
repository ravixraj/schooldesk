<script lang="ts">
  import { onMount } from "svelte";
  import { client } from "#lib/api.js";
  import { auth } from "#lib/stores/auth.svelte.js";
  import { statusStyles } from "#lib/status.js";
  import { schoolDate } from "#lib/validation.js";
  import * as Card from "#lib/components/ui/card/index.js";
  import * as Select from "#lib/components/ui/select/index.js";
  import { Button } from "#lib/components/ui/button/index.js";
  import { Spinner } from "#lib/components/ui/spinner/index.js";
  import DatePicker from "#lib/components/DatePicker.svelte";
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
    <Card.Header class="gap-1 px-4 sm:px-6">
      <Card.Title class="flex items-center gap-2">
        <IconUsersGroup class="size-4 text-primary/70" aria-hidden="true" />
        Class attendance
      </Card.Title>
      <Card.Description>
        Choose a class in your school to view its attendance report.
      </Card.Description>
    </Card.Header>
    <Card.Content class="gap-4 px-4 sm:px-6">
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
        <div class="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
          <div class="flex w-full flex-col gap-1.5">
            <label for="principal-attendance-team" class="text-sm font-medium">
              Class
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
          </div>
          <div class="flex w-full flex-col gap-1.5">
            <label for="principal-attendance-date" class="text-sm font-medium">
              Date
            </label>
            <DatePicker
              id="principal-attendance-date"
              label="Attendance date"
              max={auth.schoolDate || schoolDate()}
              value={date}
              onchange={(value) => {
                date = value;
                void loadReport(selectedTeamId, value);
              }}
            />
          </div>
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
            class="grid grid-cols-3 gap-2 sm:gap-3"
            aria-label="Attendance summary"
          >
            {#each [{ key: "present", label: "Present", status: "PRESENT" }, { key: "absent", label: "Absent", status: "ABSENT" }, { key: "leave", label: "Leave", status: "LEAVE" }] as item (item.key)}
              <div
                class={[
                  "rounded-lg border py-3 text-center sm:py-4",
                  statusStyles[item.status as "PRESENT" | "ABSENT" | "LEAVE"],
                ]}
              >
                <div
                  class="text-2xl leading-tight font-semibold tabular-nums sm:text-3xl"
                >
                  {report.summary[item.key as "present" | "absent" | "leave"]}
                </div>
                <div class="mt-0.5 text-xs font-medium sm:text-sm">
                  {item.label}
                </div>
              </div>
            {/each}
          </section>

          <section class="space-y-3 rounded-lg border p-3 sm:p-4">
            <h2 class="flex items-center gap-2 text-base font-semibold">
              <IconCalendarCheck
                class="size-4 text-primary/70"
                aria-hidden="true"
              />
              Absent students
            </h2>
            {#if report.absentStudents.length}
              <ul class="divide-y" aria-label="Absent students">
                {#each report.absentStudents as student (student.id)}
                  <li
                    class="flex flex-col gap-1 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <span class="font-medium">{student.name}</span>
                    <span class="text-sm text-muted-foreground">
                      {student.email}
                    </span>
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
