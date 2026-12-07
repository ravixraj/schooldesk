<script lang="ts">
  import StudentFees from "#lib/components/StudentFees.svelte";
</script>

<svelte:head>
  <title>Fees</title>
  <meta
    name="description"
    content="View your academic year fees and payments."
  />
</svelte:head>

<main
  class="mx-auto flex min-h-dvh w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10 lg:px-8"
>
  <StudentFees />
</main>
