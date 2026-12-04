<script lang="ts">
  import { onMount } from "svelte";
  import { now } from "@internationalized/date";
  import IconUser from "@tabler/icons-svelte/icons/user";
  import IconUsersGroup from "@tabler/icons-svelte/icons/users-group";
  import IconSchool from "@tabler/icons-svelte/icons/school";
  import IconPresentation from "@tabler/icons-svelte/icons/presentation";
  import IconBuildingCommunity from "@tabler/icons-svelte/icons/building-community";
  import IconCalendarEvent from "@tabler/icons-svelte/icons/calendar-event";
  import IconCalendarCheck from "@tabler/icons-svelte/icons/calendar-check";
  import { client } from "#lib/api.js";
  import { auth } from "#lib/stores/auth.svelte.js";
  import { schoolDate } from "#lib/validation.js";
  import { Badge } from "#lib/components/ui/badge/index.js";
  import { Button } from "#lib/components/ui/button/index.js";
  import * as Card from "#lib/components/ui/card/index.js";
  import { Spinner } from "#lib/components/ui/spinner/index.js";
  import {
    statusLabels,
    statusStyles,
    type AppStatus,
    type AttendanceStatus,
  } from "#lib/status.js";

  // Same tile colours the attendance pages already use.
  const tones = {
    neutral: "border-border bg-muted/20 text-foreground",
    primary: "border-primary/20 bg-primary/5 text-primary",
    success: statusStyles.PRESENT,
    destructive: statusStyles.ABSENT,
  };

  type StudentData = {
    present: number;
    total: number;
    todayStatus: AttendanceStatus | null;
  };
  type TeacherData = {
    className: string;
    total: number;
    present: number;
    absent: number;
    submission: "submitted" | "partial" | "pending";
  };

  let studentData = $state<StudentData | null>(null);
  let teacherData = $state<TeacherData | null>(null);
  let adminData = $state<{ schools: number; users: number } | null>(null);
  let principalData = $state<{ classes: number } | null>(null);
  let loading = $state(true);
  let errorMessage = $state("");

  const role = $derived(auth.user?.role ?? "STUDENT");
  const today = $derived(auth.schoolDate || schoolDate());
  const firstName = $derived(auth.user?.name.trim().split(/\s+/)[0] ?? "there");
  const schoolName = $derived(auth.user?.org?.name ?? "");
  const className = $derived(
    role === "STUDENT" ? (auth.user?.teamMember?.team.name ?? "") : "",
  );
  const percent = $derived(
    studentData && studentData.total > 0
      ? Math.round((studentData.present / studentData.total) * 100)
      : 0,
  );

  const hour = now("Asia/Kolkata").hour;
  const greeting =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const formattedDate = $derived.by(() => {
    const parsed = new Date(`${today}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime())) return today;
    return new Intl.DateTimeFormat("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(parsed);
  });

  const RoleIcon = $derived.by(() => {
    switch (role) {
      case "STUDENT":
        return IconUser;
      case "TEACHER":
        return IconPresentation;
      case "PRINCIPAL":
        return IconSchool;
      case "ADMIN":
        return IconBuildingCommunity;
    }
  });

  async function load() {
    loading = true;
    errorMessage = "";
    try {
      if (role === "STUDENT") {
        const response = await client.api.attendance.me.$get(
          { query: { summary: "true", limit: "1" } },
          { init: { signal: AbortSignal.timeout(20_000) } },
        );
        const result = await response.json();
        if (!result.success) {
          if (response.status === 401) auth.clearUser();
          throw new Error(result.message || "Unable to load your attendance");
        }
        const summary = result.data.summary;
        const latest = result.data.records[0];
        studentData = {
          present: summary?.present ?? 0,
          total: summary?.total ?? 0,
          todayStatus: latest?.date === today ? latest.status : null,
        };
      } else if (role === "TEACHER") {
        const response = await client.api.team.member.$get(
          { query: { date: today } },
          { init: { signal: AbortSignal.timeout(20_000) } },
        );
        const result = await response.json();
        if (!result.success) {
          if (response.status === 401) auth.clearUser();
          throw new Error(result.message || "Unable to load your class");
        }
        const users = result.data.users;
        const present = users.filter(
          (user) => user.status === "PRESENT",
        ).length;
        const absent = users.filter((user) => user.status === "ABSENT").length;
        const marked = users.filter((user) => user.status !== null).length;
        teacherData = {
          className: result.data.teamName,
          total: users.length,
          present,
          absent,
          submission:
            users.length > 0 && marked === users.length
              ? "submitted"
              : marked > 0
                ? "partial"
                : "pending",
        };
      } else if (role === "PRINCIPAL") {
        const response = await client.api.team.all.$get(undefined, {
          init: { signal: AbortSignal.timeout(20_000) },
        });
        const result = await response.json();
        if (!result.success) {
          if (response.status === 401) auth.clearUser();
          throw new Error(result.message || "Unable to load your school");
        }
        principalData = { classes: result.data.teams.length };
      } else {
        const response = await client.api.admin.info.$get(undefined, {
          init: { signal: AbortSignal.timeout(20_000) },
        });
        const result = await response.json();
        if (!result.success) {
          if (response.status === 401) auth.clearUser();
          throw new Error(
            result.message || "Unable to load the platform overview",
          );
        }
        adminData = {
          schools: result.data.orgCount,
          users: result.data.userCount,
        };
      }
    } catch (error) {
      errorMessage =
        error instanceof Error ? error.message : "Unable to load your overview";
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    void load();
  });
</script>

<!-- Same summary tile used on the attendance pages. -->
{#snippet statTile(value: string | number, label: string, style: string)}
  <div class={["rounded-lg border py-3 text-center sm:py-4", style]}>
    <div class="text-2xl leading-tight font-semibold tabular-nums sm:text-3xl">
      {value}
    </div>
    <div class="mt-0.5 text-xs font-medium sm:text-sm">{label}</div>
  </div>
{/snippet}

<!-- Same Badge treatment as StatusBadge, used for submission/today status. -->
{#snippet stateBadge(label: string, status: AppStatus | null)}
  {#if status}
    <Badge variant="outline" class={statusStyles[status]}>{label}</Badge>
  {:else}
    <Badge variant="secondary">{label}</Badge>
  {/if}
{/snippet}

<main
  class="mx-auto flex min-h-dvh w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10 lg:px-8"
>
  <Card.Root>
    <Card.Header class="gap-1 px-4 sm:px-6">
      <Card.Title class="flex flex-wrap items-center justify-between gap-2">
        <span class="flex items-center gap-2">
          <RoleIcon class="size-5 text-primary/70" aria-hidden="true" />
          {greeting}, {firstName}
          <span aria-hidden="true">👋</span>
        </span>
        <Badge variant="outline" class="px-3 py-1 tracking-wide uppercase">
          {role}
        </Badge>
      </Card.Title>
      <Card.Description class="flex items-center gap-2">
        <IconCalendarEvent class="size-4" aria-hidden="true" />
        {formattedDate}
      </Card.Description>
    </Card.Header>

    {#if schoolName || className}
      <Card.Content class="px-4 sm:px-6">
        <div
          class="flex items-start gap-2 rounded-lg border bg-muted/20 px-4 py-3"
        >
          <IconSchool
            class="mt-0.5 size-4 shrink-0 text-primary/70"
            aria-hidden="true"
          />
          <div class="flex min-w-0 flex-col gap-0.5">
            {#if schoolName}
              <span class="font-medium">{schoolName}</span>
            {/if}
            {#if className}
              <span class="text-sm text-muted-foreground">{className}</span>
            {/if}
          </div>
        </div>
      </Card.Content>
    {/if}
  </Card.Root>

  {#if loading}
    <div
      role="status"
      class="flex flex-col items-center justify-center gap-3 px-4 py-10 text-muted-foreground"
    >
      <Spinner
        class="size-6 text-primary"
        role="presentation"
        aria-hidden="true"
      />
      <p class="text-sm">Loading your overview…</p>
    </div>
  {:else if errorMessage}
    <div class="space-y-3">
      <p role="alert">{errorMessage}</p>
      <Button variant="outline" class="min-h-11" onclick={() => void load()}
        >Try again</Button
      >
    </div>
  {:else if role === "STUDENT"}
    <Card.Root>
      <Card.Header class="gap-1 px-4 sm:px-6">
        <Card.Title class="flex items-center gap-2">
          <IconCalendarCheck
            class="size-4 text-primary/70"
            aria-hidden="true"
          />
          My attendance
        </Card.Title>
        <Card.Description>Your attendance at a glance</Card.Description>
      </Card.Header>
      <Card.Content class="gap-4 px-4 sm:px-6">
        <div class="grid grid-cols-2 gap-2 sm:gap-3">
          {@render statTile(
            `${percent}%`,
            "Attendance percentage",
            tones.primary,
          )}
          {@render statTile(
            studentData?.present ?? 0,
            "Days present",
            tones.success,
          )}
        </div>
        <div
          class="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-muted/20 px-4 py-3"
        >
          {@render stateBadge(
            studentData?.todayStatus
              ? statusLabels[studentData.todayStatus]
              : "Not marked yet",
            studentData?.todayStatus ?? null,
          )}
          <span class="text-sm text-muted-foreground">(marked by teacher)</span>
        </div>
      </Card.Content>
    </Card.Root>
  {:else if role === "TEACHER"}
    <div class="grid gap-6 lg:grid-cols-2">
      <Card.Root>
        <Card.Header class="gap-1 px-4 sm:px-6">
          <Card.Title class="flex items-center gap-2">
            <IconPresentation
              class="size-4 text-primary/70"
              aria-hidden="true"
            />
            My assigned class
          </Card.Title>
          <Card.Description>The class you lead</Card.Description>
        </Card.Header>
        <Card.Content class="gap-4 px-4 sm:px-6">
          <div class="flex flex-col gap-1">
            <span class="text-lg leading-tight font-semibold">
              {teacherData?.className ?? "—"}
            </span>
            <span class="text-sm text-muted-foreground">
              Class teacher · {teacherData?.total ?? 0}
              {(teacherData?.total ?? 0) === 1 ? "student" : "students"}
            </span>
          </div>
        </Card.Content>
      </Card.Root>

      <Card.Root>
        <Card.Header class="gap-1 px-4 sm:px-6">
          <Card.Title class="flex items-center gap-2">
            <IconUsersGroup class="size-4 text-primary/70" aria-hidden="true" />
            Today's class attendance
          </Card.Title>
          <Card.Description>Attendance marked for today</Card.Description>
        </Card.Header>
        <Card.Content class="gap-4 px-4 sm:px-6">
          <div class="grid grid-cols-3 gap-2 sm:gap-3">
            {@render statTile(teacherData?.total ?? 0, "Total", tones.neutral)}
            {@render statTile(
              teacherData?.present ?? 0,
              "Present",
              tones.success,
            )}
            {@render statTile(
              teacherData?.absent ?? 0,
              "Absent",
              tones.destructive,
            )}
          </div>
          <div
            class="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-muted/20 px-4 py-3"
          >
            <span class="text-sm text-muted-foreground">Attendance status</span>
            {#if teacherData?.submission === "submitted"}
              {@render stateBadge("Submitted", "APPROVED")}
            {:else if teacherData?.submission === "partial"}
              {@render stateBadge("In progress", "PENDING")}
            {:else}
              {@render stateBadge("Not submitted", null)}
            {/if}
          </div>
        </Card.Content>
      </Card.Root>
    </div>
  {:else if role === "PRINCIPAL"}
    <Card.Root>
      <Card.Header class="gap-1 px-4 sm:px-6">
        <Card.Title class="flex items-center gap-2">
          <IconSchool class="size-4 text-primary/70" aria-hidden="true" />
          School snapshot
        </Card.Title>
        <Card.Description>Your school at a glance</Card.Description>
      </Card.Header>
      <Card.Content class="gap-4 px-4 sm:px-6">
        <div class="grid grid-cols-2 gap-2 sm:gap-3">
          {@render statTile(
            principalData?.classes ?? 0,
            "Classes",
            tones.primary,
          )}
        </div>
      </Card.Content>
    </Card.Root>
  {:else}
    <Card.Root>
      <Card.Header class="gap-1 px-4 sm:px-6">
        <Card.Title class="flex items-center gap-2">
          <IconBuildingCommunity
            class="size-4 text-primary/70"
            aria-hidden="true"
          />
          Platform overview
        </Card.Title>
        <Card.Description>Across all schools</Card.Description>
      </Card.Header>
      <Card.Content class="gap-4 px-4 sm:px-6">
        <div class="grid grid-cols-2 gap-2 sm:gap-3">
          {@render statTile(
            adminData?.schools ?? 0,
            "Total schools",
            tones.primary,
          )}
          {@render statTile(
            adminData?.users ?? 0,
            "Total users",
            tones.neutral,
          )}
        </div>
      </Card.Content>
    </Card.Root>
  {/if}
</main>
