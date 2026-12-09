<script lang="ts">
  import { onMount, type Snippet } from "svelte";
  import IconUsersGroup from "@tabler/icons-svelte/icons/users-group";
  import IconUsers from "@tabler/icons-svelte/icons/users";
  import IconSchool from "@tabler/icons-svelte/icons/school";
  import IconBuildingCommunity from "@tabler/icons-svelte/icons/building-community";
  import IconCalendarCheck from "@tabler/icons-svelte/icons/calendar-check";
  import IconCash from "@tabler/icons-svelte/icons/cash";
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

  type Detail = {
    label: string;
    value: string;
    icon: typeof IconSchool;
  };

  type StudentData = {
    present: number;
    absent: number;
    leave: number;
    total: number;
    todayStatus: AttendanceStatus | null;
  };
  type FeeRow = {
    id: string;
    academicYear: string;
    month: string;
    amount: number;
    paidAmount: number;
    status: "UNPAID" | "PARTIAL" | "PAID";
    teamName: string | null;
  };
  type TeacherData = {
    total: number;
    present: number;
    absent: number;
    leave: number;
    submission: "submitted" | "partial" | "pending";
  };

  let studentData = $state<StudentData | null>(null);
  let studentFees = $state<FeeRow[]>([]);
  let teacherData = $state<TeacherData | null>(null);
  let adminData = $state<{ schools: number; users: number } | null>(null);
  let principalData = $state<{ classes: number } | null>(null);
  let loading = $state(true);
  let errorMessage = $state("");

  const role = $derived(auth.user?.role ?? "STUDENT");
  const today = $derived(auth.schoolDate || schoolDate());
  const sunday = $derived(new Date(`${today}T00:00:00Z`).getUTCDay() === 0);
  const dateLabel = $derived(
    new Intl.DateTimeFormat("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${today}T00:00:00Z`)),
  );
  const firstName = $derived(auth.user?.name.trim().split(/\s+/)[0] ?? "there");
  const schoolName = $derived(auth.user?.org?.name?.trim() ?? "");
  const classNames = $derived.by(() => {
    const names = [
      role === "STUDENT" ? auth.user?.teamMember?.team?.name : undefined,
      ...(auth.user?.ledTeams ?? []).map((team) => team.name),
    ];
    return [
      ...new Set(
        names
          .map((name) => name?.trim())
          .filter((name): name is string => !!name),
      ),
    ].join(", ");
  });
  const details = $derived.by((): Detail[] => {
    const rows: Detail[] = [];
    if (schoolName) {
      rows.push({ label: "School", value: schoolName, icon: IconSchool });
    }
    if (classNames) {
      rows.push({
        label: role === "TEACHER" ? "Class Teacher" : "Class",
        value: classNames,
        icon: IconUsers,
      });
    }
    return rows;
  });
  const percent = $derived(
    studentData && studentData.total > 0
      ? Math.round((studentData.present / studentData.total) * 100)
      : 0,
  );

  // Fees are paise integers; display them as rupees.
  const money = (paise: number) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    }).format(paise / 100);
  const monthLabel = (month: string) =>
    new Intl.DateTimeFormat("en-IN", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${month}T00:00:00Z`));
  const currentMonth = $derived(`${today.slice(0, 7)}-01`);
  const currentFee = $derived(
    studentFees.find((fee) => fee.month === currentMonth) ?? null,
  );
  const previousDues = $derived(
    studentFees.filter(
      (fee) => fee.month < currentMonth && fee.amount - fee.paidAmount > 0,
    ),
  );
  const previousDueTotal = $derived(
    previousDues.reduce((sum, fee) => sum + (fee.amount - fee.paidAmount), 0),
  );

  const indiaHour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date())
      .find((part) => part.type === "hour")?.value ?? "0",
  );
  const greeting =
    indiaHour < 12
      ? "Good morning"
      : indiaHour < 17
        ? "Good afternoon"
        : "Good evening";

  async function load() {
    loading = true;
    errorMessage = "";
    try {
      if (role === "STUDENT") {
        const [attendanceResponse, feeResponse] = await Promise.all([
          client.api.attendance.me.$get(
            { query: { summary: "true", limit: "1" } },
            { init: { signal: AbortSignal.timeout(20_000) } },
          ),
          client.api.fees.me.$get(undefined, {
            init: { signal: AbortSignal.timeout(20_000) },
          }),
        ]);
        const result = await attendanceResponse.json();
        if (!result.success) {
          if (attendanceResponse.status === 401) auth.clearUser();
          throw new Error(result.message || "Unable to load your attendance");
        }
        const feeResult = await feeResponse.json();
        if (!feeResult.success) {
          if (feeResponse.status === 401) auth.clearUser();
          throw new Error(feeResult.message || "Unable to load your fees");
        }
        const summary = result.data.summary;
        const latest = result.data.records[0];
        studentData = {
          present: summary?.present ?? 0,
          absent: summary?.absent ?? 0,
          leave: summary?.leave ?? 0,
          total: summary?.total ?? 0,
          todayStatus: latest?.date === today ? latest.status : null,
        };
        studentFees = feeResult.data.fees;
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
        const leave = users.filter((user) => user.status === "LEAVE").length;
        const marked = users.filter((user) => user.status !== null).length;
        teacherData = {
          total: users.length,
          present,
          absent,
          leave,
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

<!-- Shared attendance status row; hidden on Sundays for both roles. -->
{#snippet attendanceStatusRow(label: string, content: Snippet)}
  {#if !sunday}
    <div
      class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg border bg-muted/20 px-4 py-3"
    >
      <span class="flex items-center gap-2 text-sm font-medium">
        <IconCalendarCheck class="size-4 text-primary/70" aria-hidden="true" />
        {label}
      </span>
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
        {@render content()}
      </div>
    </div>
  {/if}
{/snippet}

{#snippet studentAttendanceStatus()}
  {@render stateBadge(
    studentData?.todayStatus
      ? statusLabels[studentData.todayStatus]
      : "Not marked yet",
    studentData?.todayStatus ?? null,
  )}
  <span class="text-xs text-muted-foreground">
    {studentData?.todayStatus ? "Marked by teacher" : "Awaiting teacher"}
  </span>
{/snippet}

{#snippet teacherAttendanceStatus()}
  {#if teacherData?.submission === "submitted"}
    {@render stateBadge("Submitted", "APPROVED")}
  {:else if teacherData?.submission === "partial"}
    {@render stateBadge("In progress", "PENDING")}
  {:else}
    {@render stateBadge("Not submitted", null)}
  {/if}
{/snippet}

<main
  class="mx-auto flex min-h-dvh w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10 lg:px-8"
>
  <Card.Root>
    <Card.Header class="gap-1 px-4 sm:px-6">
      <Card.Title>
        {greeting}, {firstName}
        <span aria-hidden="true">👋</span>
      </Card.Title>
      <Card.Description>{dateLabel}</Card.Description>
    </Card.Header>

    {#if details.length}
      <Card.Content class="px-4 sm:px-6">
        <dl class="grid gap-4 sm:grid-cols-2">
          {#each details as detail (detail.label)}
            {@const DetailIcon = detail.icon}
            <div
              class="flex min-w-0 items-center gap-3 rounded-lg border bg-muted/20 p-4"
            >
              <div
                class="flex size-10 shrink-0 items-center justify-center rounded-md bg-background text-primary ring-1 ring-border/70"
                aria-hidden="true"
              >
                <DetailIcon class="size-4.5" />
              </div>
              <div class="min-w-0 flex-1">
                <dt
                  class="text-xs font-medium uppercase tracking-wide text-muted-foreground"
                >
                  {detail.label}
                </dt>
                <dd
                  class="mt-0.5 min-w-0 text-sm font-medium leading-normal wrap-anywhere"
                >
                  {detail.value}
                </dd>
              </div>
            </div>
          {/each}
        </dl>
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
      <Button variant="outline" class="min-h-11" onclick={() => void load()}>
        Try again
      </Button>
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
        {@render attendanceStatusRow(
          "Today's attendance",
          studentAttendanceStatus,
        )}
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
          {@render statTile(
            `${percent}%`,
            "Attendance percentage",
            "border-primary/20 bg-primary/5 text-primary",
          )}
          {@render statTile(
            studentData?.present ?? 0,
            "Days present",
            statusStyles.PRESENT,
          )}
          {@render statTile(
            studentData?.absent ?? 0,
            "Days absent",
            statusStyles.ABSENT,
          )}
          {@render statTile(
            studentData?.leave ?? 0,
            "Days on leave",
            statusStyles.LEAVE,
          )}
        </div>
      </Card.Content>
    </Card.Root>

    <Card.Root>
      <Card.Header class="gap-1 px-4 sm:px-6">
        <Card.Title class="flex items-center gap-2">
          <IconCash class="size-4 text-primary/70" aria-hidden="true" />
          My fees
        </Card.Title>
        <Card.Description>
          {monthLabel(currentMonth)} fee status and pending dues.
        </Card.Description>
      </Card.Header>
      <Card.Content class="gap-3 px-4 sm:px-6">
        <div
          class="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/20 p-4"
        >
          <div class="min-w-0 space-y-1">
            <p
              class="text-xs font-medium uppercase tracking-wide text-muted-foreground"
            >
              This month
            </p>
            <p class="text-lg font-semibold">{monthLabel(currentMonth)}</p>
            <p class="text-sm text-muted-foreground">
              Fee {money(currentFee?.amount ?? 0)} · Paid {money(
                currentFee?.paidAmount ?? 0,
              )}
              {#if currentFee?.teamName}
                · {currentFee.teamName}
              {/if}
            </p>
          </div>
          <div class="text-right">
            {#if currentFee}
              <Badge variant="outline" class={statusStyles[currentFee.status]}>
                {statusLabels[currentFee.status]}
              </Badge>
            {:else}
              <Badge variant="secondary">Not generated</Badge>
            {/if}
            <p class="mt-1 text-sm font-semibold tabular-nums">
              Due {money(
                currentFee ? currentFee.amount - currentFee.paidAmount : 0,
              )}
            </p>
          </div>
        </div>

        {#if previousDues.length}
          <div class="space-y-2 rounded-lg border p-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p class="text-sm font-medium">Previous months due</p>
              <p class="text-sm font-semibold tabular-nums text-destructive">
                {money(previousDueTotal)}
              </p>
            </div>
            <ul class="divide-y">
              {#each previousDues.slice(-3) as fee (fee.id)}
                <li
                  class="flex items-center justify-between gap-3 py-2 text-sm"
                >
                  <span>{monthLabel(fee.month)}</span>
                  <span class="flex items-center gap-2 tabular-nums">
                    {money(fee.amount - fee.paidAmount)}
                    <Badge variant="outline" class={statusStyles[fee.status]}>
                      {statusLabels[fee.status]}
                    </Badge>
                  </span>
                </li>
              {/each}
            </ul>
          </div>
        {/if}

        <Button variant="outline" class="min-h-11" href="/fees">
          View Fee Details
        </Button>
      </Card.Content>
    </Card.Root>
  {:else if role === "TEACHER"}
    <Card.Root>
      <Card.Header class="gap-1 px-4 sm:px-6">
        <Card.Title class="flex items-center gap-2">
          <IconUsersGroup class="size-4 text-primary/70" aria-hidden="true" />
          Today's class attendance
        </Card.Title>
        <Card.Description>Attendance marked for today</Card.Description>
      </Card.Header>
      <Card.Content class="gap-4 px-4 sm:px-6">
        {@render attendanceStatusRow(
          "Attendance status",
          teacherAttendanceStatus,
        )}
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
          {@render statTile(
            teacherData?.total ?? 0,
            "Total",
            "border-border bg-muted/20 text-foreground",
          )}
          {@render statTile(
            teacherData?.present ?? 0,
            "Present",
            statusStyles.PRESENT,
          )}
          {@render statTile(
            teacherData?.absent ?? 0,
            "Absent",
            statusStyles.ABSENT,
          )}
          {@render statTile(
            teacherData?.leave ?? 0,
            "Leave",
            statusStyles.LEAVE,
          )}
        </div>
      </Card.Content>
    </Card.Root>
  {:else if role === "PRINCIPAL"}
    <Card.Root>
      <Card.Header class="gap-1 px-4 sm:px-6">
        <Card.Title class="flex items-center gap-2">
          <IconSchool class="size-4 text-primary/70" aria-hidden="true" />
          School overview
        </Card.Title>
        <Card.Description>
          You school class, students, and more
        </Card.Description>
      </Card.Header>
      <Card.Content class="gap-4 px-4 sm:px-6">
        <div class="grid grid-cols-2 gap-2 sm:gap-3">
          {@render statTile(
            principalData?.classes ?? 0,
            "Classes",
            "border-primary/20 bg-primary/5 text-primary",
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
            "border-primary/20 bg-primary/5 text-primary",
          )}
          {@render statTile(
            adminData?.users ?? 0,
            "Total users",
            "border-border bg-muted/20 text-foreground",
          )}
        </div>
      </Card.Content>
    </Card.Root>
  {/if}
</main>
