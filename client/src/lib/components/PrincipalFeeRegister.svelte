<script lang="ts">
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { client } from "#lib/api.js";
  import { auth } from "#lib/stores/auth.svelte.js";
  import {
    feeStatuses,
    paymentMethods,
    statusStyles,
    type PaymentMethod,
  } from "#lib/status.js";
  import { schoolDate, updateFeeRecordFormSchema } from "#lib/validation.js";
  import { handleZodError } from "#lib/handleZodError.js";
  import * as Card from "#lib/components/ui/card/index.js";
  import * as Dialog from "#lib/components/ui/dialog/index.js";
  import * as Empty from "#lib/components/ui/empty/index.js";
  import * as Field from "#lib/components/ui/field/index.js";
  import * as Select from "#lib/components/ui/select/index.js";
  import { Badge } from "#lib/components/ui/badge/index.js";
  import { Button } from "#lib/components/ui/button/index.js";
  import { Input } from "#lib/components/ui/input/index.js";
  import { Spinner } from "#lib/components/ui/spinner/index.js";
  import StatusBadge from "#lib/components/StatusBadge.svelte";
  import DatePicker from "#lib/components/DatePicker.svelte";
  import IconCash from "@tabler/icons-svelte/icons/cash";
  import IconClipboardList from "@tabler/icons-svelte/icons/clipboard-list";

  type FeeRow = {
    id: string;
    userid: string;
    teamid: string;
    academicYear: string;
    month: string;
    amount: number;
    paidAmount: number;
    dueAmount: number;
    status: "UNPAID" | "PARTIAL" | "PAID";
    paymentAt: string | null;
    paymentMethod: PaymentMethod | null;
    studentName: string;
    studentEmail: string;
    teamName: string;
    receivedByName: string | null;
  };
  type Totals = { payable: number; paid: number; outstanding: number };

  const today = schoolDate();
  const startYear = Number(today.slice(0, 4));
  const calendarYears = Array.from({ length: 4 }, (_, index) =>
    String(startYear - index),
  );
  // Academic year runs April → March, so the month select starts at April.
  const monthOptions = [
    { value: "04", label: "April" },
    { value: "05", label: "May" },
    { value: "06", label: "June" },
    { value: "07", label: "July" },
    { value: "08", label: "August" },
    { value: "09", label: "September" },
    { value: "10", label: "October" },
    { value: "11", label: "November" },
    { value: "12", label: "December" },
    { value: "01", label: "January" },
    { value: "02", label: "February" },
    { value: "03", label: "March" },
  ];
  const isPrincipal = $derived(auth.user?.role === "PRINCIPAL");

  const money = (amount: number) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    }).format(amount / 100);
  const monthLabel = (month: string) =>
    new Intl.DateTimeFormat("en-IN", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${month}T00:00:00Z`));

  let selectedYear = $state(String(today.slice(0, 4)));
  let selectedMonth = $state(today.slice(5, 7));
  // The API always receives a first-of-month date and its matching April year.
  const monthValue = $derived(`${selectedYear}-${selectedMonth}-01`);
  const academicYear = $derived(
    Number(selectedMonth) >= 4
      ? `${selectedYear}-04-01`
      : `${Number(selectedYear) - 1}-04-01`,
  );
  let teamid = $state("");
  let status = $state("");
  let teams = $state<{ id: string; name: string }[]>([]);
  let records = $state<FeeRow[]>([]);
  let totals = $state<Totals>({ payable: 0, paid: 0, outstanding: 0 });
  let loading = $state(true);
  let loadError = $state("");

  let selected = $state<FeeRow | null>(null);
  let amountText = $state("");
  let paymentMethod = $state<PaymentMethod>("CASH");
  let paymentDate = $state(today);
  let saving = $state(false);

  async function load() {
    loading = true;
    loadError = "";
    try {
      const [teamResponse, registerResponse] = await Promise.all([
        client.api.team.all.$get(undefined, {
          init: { signal: AbortSignal.timeout(20_000) },
        }),
        client.api.fees.register.$get(
          {
            query: {
              academicYear,
              month: monthValue,
              teamid: teamid || undefined,
              status: status ? (status as FeeRow["status"]) : undefined,
            },
          },
          { init: { signal: AbortSignal.timeout(20_000) } },
        ),
      ]);
      const teamResult = await teamResponse.json();
      const registerResult = await registerResponse.json();
      if (!teamResult.success) {
        if (teamResponse.status === 401) auth.clearUser();
        throw new Error(teamResult.message);
      }
      if (!registerResult.success) {
        if (registerResponse.status === 401) auth.clearUser();
        throw new Error(registerResult.message);
      }
      teams = teamResult.data.teams;
      records = registerResult.data.records;
      totals = registerResult.data.totals;
    } catch (error) {
      records = [];
      totals = { payable: 0, paid: 0, outstanding: 0 };
      loadError =
        error instanceof Error ? error.message : "Could not load fees.";
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    void load();
  });

  function changeYear(value: string) {
    if (!value || value === selectedYear) return;
    selectedYear = value;
    void load();
  }

  function changeMonth(value: string) {
    if (!value || value === selectedMonth) return;
    selectedMonth = value;
    void load();
  }

  function changeTeam(value: string) {
    const next = value === "__all" ? "" : value;
    if (next === teamid) return;
    teamid = next;
    void load();
  }

  function changeStatus(value: string) {
    const next = value === "__all" ? "" : value;
    if (next === status) return;
    status = next;
    void load();
  }

  function openPayment(row: FeeRow) {
    selected = row;
    amountText = (row.dueAmount / 100).toFixed(2);
    paymentMethod = "CASH";
    paymentDate = today;
  }

  async function savePayment() {
    if (!selected || saving) return;
    saving = true;
    try {
      const input = handleZodError(
        updateFeeRecordFormSchema.safeParse({
          paidAmount: Math.round(Number(amountText) * 100),
          paymentMethod,
          // Noon UTC keeps the selected calendar date stable across zones.
          paymentAt: new Date(`${paymentDate}T12:00:00Z`).toISOString(),
        }),
      );
      const response = await client.api.fees.register[":studentFeeId"].$patch(
        { param: { studentFeeId: selected.id }, json: input },
        { init: { signal: AbortSignal.timeout(20_000) } },
      );
      const result = await response.json();
      if (!result.success) {
        if (response.status === 401) auth.clearUser();
        throw new Error(result.message || "Unable to update the fee record");
      }
      toast.success("Fee record updated", {
        description: `${selected.studentName} · ${monthLabel(selected.month)} · ${money(result.data.fee.paidAmount)} paid`,
      });
      selected = null;
      await load();
    } catch (error) {
      toast.error("Unable to update the fee record.", {
        description: error instanceof Error ? error.message : String(error),
      });
    } finally {
      saving = false;
    }
  }
</script>

{#snippet statTile(value: string, label: string, style: string)}
  <div class={["rounded-lg border py-3 text-center sm:py-4", style]}>
    <div class="text-2xl leading-tight font-semibold tabular-nums sm:text-3xl">
      {value}
    </div>
    <div class="mt-0.5 text-xs font-medium sm:text-sm">{label}</div>
  </div>
{/snippet}

<Card.Root>
  <Card.Header class="gap-1 px-4 sm:px-6">
    <Card.Title class="flex items-center gap-2">
      <IconClipboardList class="size-4 text-primary/70" aria-hidden="true" />
      School fees register
    </Card.Title>
    <Card.Description>
      Each row is one student and one month. Record cash received at school in
      the register; receipts are issued on paper slips.
    </Card.Description>
  </Card.Header>

  <Card.Content class="gap-4 px-4 sm:px-6">
    <div class="grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
      <Select.Root
        type="single"
        value={selectedYear}
        onValueChange={changeYear}
      >
        <Select.Trigger
          id="register-year"
          class="min-h-11 w-full"
          aria-label="Year"
        >
          {selectedYear}
        </Select.Trigger>
        <Select.Content>
          <Select.Group>
            {#each calendarYears as year (year)}
              <Select.Item value={year} label={year}>{year}</Select.Item>
            {/each}
          </Select.Group>
        </Select.Content>
      </Select.Root>
      <Select.Root
        type="single"
        value={selectedMonth}
        onValueChange={changeMonth}
      >
        <Select.Trigger
          id="register-month"
          class="min-h-11 w-full"
          aria-label="Month"
        >
          {monthOptions.find((option) => option.value === selectedMonth)
            ?.label ?? "Month"}
        </Select.Trigger>
        <Select.Content>
          <Select.Group>
            {#each monthOptions as option (option.value)}
              <Select.Item value={option.value} label={option.label}>
                {option.label}
              </Select.Item>
            {/each}
          </Select.Group>
        </Select.Content>
      </Select.Root>
      <Select.Root
        type="single"
        value={teamid || "__all"}
        onValueChange={changeTeam}
      >
        <Select.Trigger
          id="register-team"
          class="min-h-11 w-full"
          aria-label="Class-section"
        >
          {teams.find((team) => team.id === teamid)?.name ?? "All classes"}
        </Select.Trigger>
        <Select.Content>
          <Select.Group>
            <Select.Item value="__all" label="All classes"
              >All classes</Select.Item
            >
            {#each teams as team (team.id)}
              <Select.Item value={team.id} label={team.name}
                >{team.name}</Select.Item
              >
            {/each}
          </Select.Group>
        </Select.Content>
      </Select.Root>
      <Select.Root
        type="single"
        value={status || "__all"}
        onValueChange={changeStatus}
      >
        <Select.Trigger
          id="register-status"
          class="min-h-11 w-full"
          aria-label="Fee status"
        >
          {status || "All statuses"}
        </Select.Trigger>
        <Select.Content>
          <Select.Group>
            <Select.Item value="__all" label="All statuses"
              >All statuses</Select.Item
            >
            {#each feeStatuses as value (value)}
              <Select.Item {value} label={value}>{value}</Select.Item>
            {/each}
          </Select.Group>
        </Select.Content>
      </Select.Root>
      <Button
        variant="outline"
        class="min-h-11 cursor-pointer"
        disabled={loading}
        onclick={() => void load()}
      >
        Refresh
      </Button>
    </div>

    <div class="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
      {@render statTile(
        money(totals.payable),
        "Payable",
        "border-border bg-muted/20 text-foreground",
      )}
      {@render statTile(money(totals.paid), "Collected", statusStyles.PAID)}
      {@render statTile(
        money(totals.outstanding),
        "Outstanding",
        statusStyles.UNPAID,
      )}
    </div>
  </Card.Content>

  <div>
    {#if loading && !records.length}
      <p
        class="flex items-center gap-2 p-4 text-muted-foreground sm:p-6"
        role="status"
      >
        <Spinner class="size-4" /> Loading the fee register…
      </p>
    {:else if loadError}
      <div class="space-y-3 p-4 sm:p-6">
        <p role="alert">{loadError}</p>
        <Button
          variant="outline"
          class="min-h-11 cursor-pointer"
          onclick={() => void load()}>Try again</Button
        >
      </div>
    {:else if !records.length}
      <Empty.Root>
        <Empty.Header>
          <Empty.Title>No fee records</Empty.Title>
          <Empty.Description
            >Change the filters or generate monthly fees.</Empty.Description
          >
        </Empty.Header>
      </Empty.Root>
    {:else}
      <div class="overflow-x-auto">
        <table class="w-full text-left text-sm">
          <thead
            class="bg-muted/30 text-xs text-muted-foreground uppercase tracking-wide"
          >
            <tr>
              <th scope="col" class="whitespace-nowrap px-4 py-3 font-medium"
                >Student</th
              >
              <th scope="col" class="whitespace-nowrap px-4 py-3 font-medium"
                >Class</th
              >
              <th scope="col" class="whitespace-nowrap px-4 py-3 font-medium"
                >Month</th
              >
              <th
                scope="col"
                class="whitespace-nowrap px-4 py-3 text-right font-medium"
                >Fee</th
              >
              <th
                scope="col"
                class="whitespace-nowrap px-4 py-3 text-right font-medium"
                >Paid</th
              >
              <th
                scope="col"
                class="whitespace-nowrap px-4 py-3 text-right font-medium"
                >Due</th
              >
              <th scope="col" class="whitespace-nowrap px-4 py-3 font-medium"
                >Status</th
              >
              {#if isPrincipal}<th scope="col" class="px-4 py-3 font-medium"
                  >Action</th
                >{/if}
            </tr>
          </thead>
          <tbody class="divide-y">
            {#each records as row (row.id)}
              <tr>
                <td class="px-4 py-3">
                  <span class="font-medium">{row.studentName}</span>
                  <span class="block text-xs text-muted-foreground"
                    >{row.studentEmail}</span
                  >
                </td>
                <td class="whitespace-nowrap px-4 py-3">{row.teamName}</td>
                <td class="whitespace-nowrap px-4 py-3"
                  >{monthLabel(row.month)}</td
                >
                <td class="whitespace-nowrap px-4 py-3 text-right tabular-nums"
                  >{money(row.amount)}</td
                >
                <td class="whitespace-nowrap px-4 py-3 text-right tabular-nums"
                  >{money(row.paidAmount)}</td
                >
                <td class="whitespace-nowrap px-4 py-3 text-right tabular-nums"
                  >{money(row.dueAmount)}</td
                >
                <td class="px-4 py-3">
                  <StatusBadge status={row.status} />
                  {#if row.paymentAt}
                    <span class="block text-xs text-muted-foreground">
                      {new Date(row.paymentAt).toLocaleDateString()}
                      {row.paymentMethod ? `· ${row.paymentMethod}` : ""}
                      {row.receivedByName ? `· ${row.receivedByName}` : ""}
                    </span>
                  {/if}
                </td>
                {#if isPrincipal}
                  <td class="px-4 py-3">
                    <Button
                      size="sm"
                      class="min-h-10 cursor-pointer"
                      onclick={() => openPayment(row)}
                    >
                      <IconCash data-icon="inline-start" aria-hidden="true" />
                      Record
                    </Button>
                  </td>
                {/if}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </div>
</Card.Root>

<Dialog.Root
  open={!!selected}
  onOpenChange={(open) => {
    if (!open) selected = null;
  }}
>
  <Dialog.Content>
    <Dialog.Header>
      <Dialog.Title>Fee payment register</Dialog.Title>
      <Dialog.Description>
        {selected?.studentName} · {selected ? monthLabel(selected.month) : ""} · outstanding
        {money(selected?.dueAmount ?? 0)}
      </Dialog.Description>
    </Dialog.Header>
    <form
      class="flex flex-col gap-4"
      onsubmit={(event) => {
        event.preventDefault();
        void savePayment();
      }}
    >
      <Field.Field>
        <Field.Label for="register-paid"
          >Total paid for this month (₹)</Field.Label
        >
        <Input
          id="register-paid"
          type="number"
          min="0"
          step="0.01"
          bind:value={amountText}
        />
        <Field.Description
          >Enter the total collected so far for this month.</Field.Description
        >
      </Field.Field>
      <Field.Field>
        <Field.Label for="register-method">Payment method</Field.Label>
        <Select.Root
          type="single"
          value={paymentMethod}
          onValueChange={(v) => (paymentMethod = v as PaymentMethod)}
        >
          <Select.Trigger
            id="register-method"
            class="min-h-11 w-full"
            aria-label="Payment method"
          >
            {paymentMethod}
          </Select.Trigger>
          <Select.Content>
            <Select.Group>
              {#each paymentMethods as method (method)}
                <Select.Item value={method} label={method}>{method}</Select.Item
                >
              {/each}
            </Select.Group>
          </Select.Content>
        </Select.Root>
      </Field.Field>
      <Field.Field>
        <Field.Label for="payment-date">Payment date</Field.Label>
        <DatePicker
          id="payment-date"
          label="Payment date"
          value={paymentDate}
          max={today}
          onchange={(start) => (paymentDate = start)}
        />
      </Field.Field>
      <Dialog.Footer>
        <Button type="submit" class="w-fit cursor-pointer" disabled={saving}>
          {#if saving}<Spinner data-icon="inline-start" />{/if}
          Update register
        </Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
