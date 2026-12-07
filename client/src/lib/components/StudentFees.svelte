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

  type FeeResponse = InferResponseType<typeof client.api.fees.me.$get, 200>;
  type Fee = FeeResponse extends { data: { fees: (infer Row)[] } } ? Row : never;

  let fees = $state<Fee[]>([]);
  let loading = $state(true);
  let failed = $state(false);

  const monthLabel = (month: string) =>
    new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric", timeZone: "UTC" })
      .format(new Date(`${month}T00:00:00Z`));
  const academicYearLabel = (year: string) => {
    const start = Number(year.slice(0, 4));
    return `${start}–${start + 1}`;
  };
  const money = (amount: number) =>
    new Intl.NumberFormat(undefined, { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount);

  const academicYears = $derived(
    [...new Set(fees.map((fee) => fee.academicYear))].sort((a, b) => b.localeCompare(a)),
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

{#if loading}
  <div class="flex min-h-48 items-center justify-center" role="status" aria-label="Loading fees">
    <Spinner class="size-6" />
  </div>
{:else if failed}
  <Empty.Root class="min-h-48"><Empty.Header><Empty.Title>Fees could not be loaded</Empty.Title><Empty.Description>Please refresh the page and try again.</Empty.Description></Empty.Header></Empty.Root>
{:else if fees.length === 0}
  <Empty.Root class="min-h-48"><Empty.Header><Empty.Title>No fees yet</Empty.Title><Empty.Description>Your team fees will appear here when they are set up.</Empty.Description></Empty.Header></Empty.Root>
{:else}
  <div class="grid gap-6">
    {#each academicYears as academicYear (academicYear)}
      {@const yearFees = fees.filter((fee) => fee.academicYear === academicYear)}
      {@const total = yearFees.reduce((sum, fee) => sum + fee.amount, 0)}
      {@const paid = yearFees.reduce((sum, fee) => sum + fee.paidAmount, 0)}
      {@const outstanding = total - paid}
      <Card.Root>
        <Card.Header>
          <Card.Title>Academic year {academicYearLabel(academicYear)}</Card.Title>
          <Card.Description>{yearFees[0]?.teamName}</Card.Description>
        </Card.Header>
        <Card.Content class="grid gap-3 sm:grid-cols-2">
          <article class="flex items-center justify-between gap-3 rounded-lg border p-4">
            <div>
              <p class="text-sm text-muted-foreground">Total paid</p>
              <p class="text-xl font-semibold">{money(paid)}</p>
            </div>
            <StatusBadge status="PAID" />
          </article>
          <article class="flex items-center justify-between gap-3 rounded-lg border p-4">
            <div>
              <p class="text-sm text-muted-foreground">Total outstanding</p>
              <p class="text-xl font-semibold">{money(outstanding)}</p>
            </div>
            <StatusBadge status={outstanding === 0 ? "PAID" : paid === 0 ? "UNPAID" : "PARTIAL"} />
          </article>
        </Card.Content>
        <Card.Content class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {#each yearFees as fee (fee.id)}
            <article class="grid gap-3 rounded-lg border p-4">
              <div class="flex items-start justify-between gap-3">
                <h3 class="font-medium">{monthLabel(fee.month)}</h3>
                <StatusBadge status={fee.status} />
              </div>
              <dl class="grid grid-cols-2 gap-2 text-sm">
                <div><dt class="text-muted-foreground">Fee</dt><dd>{money(fee.amount)}</dd></div>
                <div><dt class="text-muted-foreground">Paid</dt><dd>{money(fee.paidAmount)}</dd></div>
                <div class="col-span-2"><dt class="text-muted-foreground">Due</dt><dd>{money(fee.amount - fee.paidAmount)}</dd></div>
              </dl>
            </article>
          {/each}
        </Card.Content>
      </Card.Root>
    {/each}
  </div>
{/if}
