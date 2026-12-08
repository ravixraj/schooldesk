<script lang="ts">
  import { auth } from "#lib/stores/auth.svelte.js";
  import StudentFees from "#lib/components/StudentFees.svelte";
  import PrincipalFeeRegister from "#lib/components/PrincipalFeeRegister.svelte";
</script>

<svelte:head>
  <title>Fees</title>
  <meta name="description" content="School fees register and payments." />
</svelte:head>

<main
  class="mx-auto flex min-h-dvh w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10 lg:px-8"
>
  {#if auth.user?.role === "STUDENT"}
    <StudentFees />
  {:else if auth.user?.role === "PRINCIPAL" || auth.user?.role === "TEACHER"}
    <PrincipalFeeRegister />
  {/if}
</main>
