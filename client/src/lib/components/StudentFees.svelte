<script lang="ts">
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { client } from "#lib/api.js";
  import { auth } from "#lib/stores/auth.svelte.js";
  import type { InferResponseType } from "hono/client";
  import * as Card from "#lib/components/ui/card/index.js";
  import * as Empty from "#lib/components/ui/empty/index.js";
  import { Spinner } from "#lib/components/ui/spinner/index.js";
  import StatusBadge from "#lib/components/StatusBadge.svelte";
  import IconCash from "@tabler/icons-svelte/icons/cash";
  import IconAlertCircle from "@tabler/icons-svelte/icons/alert-circle";
  import IconUsersGroup from "@tabler/icons-svelte/icons/users-group";
  import IconCalendar from "@tabler/icons-svelte/icons/calendar";

  type FeeResponse = InferResponseType<typeof client.api.fees.me.$get, 200>;
  type Fee = FeeResponse extends { data: { fees: (infer Row)[] } }
    ? Row
    : never;

  let fees = $state<Fee[]>([]);
  let loading = $state(true);
  let failed = $state(false);

  const monthLabel = (month: string) =>
    new Intl.DateTimeFormat(undefined, {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${month}T00:00:00Z`));
  const academicYearLabel = (year: string) => {
    const start = Number(year.slice(0, 4));
    return `${start}-${start + 1}`;
  };
  const money = (amount: number) =>
    new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(amount);

  const academicYears = $derived(
    [...new Set(fees.map((fee) => fee.academicYear))].sort((a, b) =>
      b.localeCompare(a),
    ),
  );

  onMount(async () => {
    try {
      const response = await client.api.fees.me.$get(
        {},
        { init: { signal: AbortSignal.timeout(20_000) } },
      );
      const result = await response.json();
      if (!result.success) {
        if (response.status === 401) auth.clearUser();
        throw new Error(result.message);
      }
      fees = result.data.fees as Fee[];
    } catch (error) {
      failed = true;
      toast.error("Unable to load your fees.", {
        description: error instanceof Error ? error.message : String(error),
      });
    } finally {
      loading = false;
    }
  });
</script>

{#snippet feeDetailCard(
  label: string,
  value: string,
  Icon: typeof IconCash,
  status?: "UNPAID" | "PARTIAL" | "PAID",
)}
  <div
    class="flex min-w-0 items-center gap-3 rounded-lg border bg-muted/20 p-4"
  >
    <div
      class="flex size-10 shrink-0 items-center justify-center rounded-md bg-background text-primary ring-1 ring-border/70"
      aria-hidden="true"
    >
      <Icon class="size-4.5" />
    </div>
    <div class="min-w-0 flex-1">
      <dt
        class="text-xs font-medium tracking-wide text-muted-foreground uppercase"
      >
        {label}
      </dt>
      <dd
        class="mt-0.5 min-w-0 text-sm font-medium leading-normal wrap-anywhere"
      >
        {value}
      </dd>
    </div>
    {#if status}
      <StatusBadge {status} />
    {/if}
  </div>
{/snippet}

{#if loading}
  <div
    class="flex min-h-48 items-center justify-center text-muted-foreground"
    role="status"
    aria-label="Loading fees"
  >
    <Spinner class="size-6" />
  </div>
{:else if failed}
  <Empty.Root class="min-h-48 border bg-card text-card-foreground shadow-xs">
    <Empty.Header>
      <Empty.Title>Fees could not be loaded</Empty.Title>
      <Empty.Description>
        Please refresh the page and try again.
      </Empty.Description>
    </Empty.Header>
  </Empty.Root>
{:else if fees.length === 0}
  <Empty.Root class="min-h-48 border bg-card text-card-foreground shadow-xs">
    <Empty.Header>
      <Empty.Title>No fees yet</Empty.Title>
      <Empty.Description>
        Your team fees will appear here when they are set up.
      </Empty.Description>
    </Empty.Header>
  </Empty.Root>
{:else}
  <div class="grid gap-6">
    {#each academicYears as academicYear (academicYear)}
      {@const yearFees = fees.filter(
        (fee) => fee.academicYear === academicYear,
      )}
      {@const total = yearFees.reduce((sum, fee) => sum + fee.amount, 0)}
      {@const paid = yearFees.reduce((sum, fee) => sum + fee.paidAmount, 0)}
      {@const outstanding = total - paid}
      <Card.Root>
        <Card.Header>
          <Card.Title>My fees</Card.Title>
        </Card.Header>
        <Card.Content>
          <dl class="grid grid-cols-1 gap-4 md:grid-cols-2">
            {@render feeDetailCard("Total paid", money(paid), IconCash, "PAID")}
            {@render feeDetailCard(
              "Total outstanding",
              money(outstanding),
              IconAlertCircle,
              outstanding === 0 ? "PAID" : paid === 0 ? "UNPAID" : "PARTIAL",
            )}
            {@render feeDetailCard(
              "Class",
              yearFees[0]?.teamName ?? "—",
              IconUsersGroup,
            )}
            {@render feeDetailCard(
              "Academic year",
              academicYearLabel(academicYear),
              IconCalendar,
            )}
          </dl>
        </Card.Content>
        <Card.Content class="p-0">
          <div class="rounded-b-xl border-t">
            <table class="block w-full text-left text-sm sm:table">
              <thead
                class="hidden bg-muted/30 text-xs text-muted-foreground uppercase tracking-wide sm:table-header-group"
              >
                <tr>
                  <th scope="col" class="px-4 py-3 font-medium sm:px-6">
                    Month
                  </th>
                  <th
                    scope="col"
                    class="px-4 py-3 text-right font-medium sm:px-6"
                  >
                    Fee
                  </th>
                  <th
                    scope="col"
                    class="px-4 py-3 text-right font-medium sm:px-6"
                  >
                    Paid
                  </th>
                  <th
                    scope="col"
                    class="px-4 py-3 text-center font-medium sm:px-6"
                  >
                    Status
                  </th>
                  <th
                    scope="col"
                    class="px-4 py-3 text-right font-medium sm:px-6"
                  >
                    Due
                  </th>
                </tr>
              </thead>
              <tbody class="block divide-y divide-border sm:table-row-group">
                {#each yearFees as fee (fee.id)}
                  <tr
                    class="block p-3 transition-colors hover:bg-muted/30 sm:table-row sm:p-0"
                  >
                    <th
                      scope="row"
                      class="block pb-2 font-medium sm:table-cell sm:whitespace-nowrap sm:px-6 sm:py-3"
                    >
                      {monthLabel(fee.month)}
                    </th>
                    <td
                      class="flex items-center justify-between gap-3 py-1.5 tabular-nums sm:table-cell sm:whitespace-nowrap sm:px-6 sm:py-3 sm:text-right"
                    >
                      <span class="text-xs text-muted-foreground sm:hidden">
                        Fee
                      </span>
                      {money(fee.amount)}
                    </td>
                    <td
                      class="flex items-center justify-between gap-3 py-1.5 tabular-nums sm:table-cell sm:whitespace-nowrap sm:px-6 sm:py-3 sm:text-right"
                    >
                      <span class="text-xs text-muted-foreground sm:hidden">
                        Paid
                      </span>
                      {money(fee.paidAmount)}
                    </td>
                    <td
                      class="flex items-center justify-between gap-3 py-1.5 sm:table-cell sm:px-6 sm:py-3 sm:text-center"
                    >
                      <span class="text-xs text-muted-foreground sm:hidden">
                        Status
                      </span>
                      <StatusBadge status={fee.status} />
                    </td>
                    <td
                      class="flex items-center justify-between gap-3 py-1.5 tabular-nums sm:table-cell sm:whitespace-nowrap sm:px-6 sm:py-3 sm:text-right"
                    >
                      <span class="text-xs text-muted-foreground sm:hidden">
                        Due
                      </span>
                      {money(fee.amount - fee.paidAmount)}
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        </Card.Content>
      </Card.Root>
    {/each}
  </div>
{/if}
