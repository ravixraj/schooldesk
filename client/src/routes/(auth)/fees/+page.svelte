<script lang="ts">
  import * as Card from "#lib/components/ui/card/index.js";
  import StudentFees from "#lib/components/StudentFees.svelte";
</script>

<svelte:head>
  <title>My fees</title>
  <meta name="description" content="View your academic year fees and payments." />
</svelte:head>

<main class="mx-auto flex min-h-dvh w-full max-w-5xl flex-col gap-6 px-4 py-7 sm:px-6 sm:py-10">
  <Card.Root>
    <Card.Header>
      <Card.Title>My fees</Card.Title>
      <Card.Description>Review your monthly fees and payment status by academic year.</Card.Description>
    </Card.Header>
  </Card.Root>
  <StudentFees />
</main>
