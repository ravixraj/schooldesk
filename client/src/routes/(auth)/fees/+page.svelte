<script lang="ts">
  import { auth } from "#lib/stores/auth.svelte.js";
  import StudentFees from "#lib/components/StudentFees.svelte";
  import PrincipalFeeRegister from "#lib/components/PrincipalFeeRegister.svelte";
</script>

<svelte:head>
  <title>Fees</title>
  <meta name="description" content="School fees register and payments." />
</svelte:head>

{#if auth.user?.role === "STUDENT"}
  <StudentFees />
{:else if auth.user?.role === "PRINCIPAL" || auth.user?.role === "TEACHER"}
  <PrincipalFeeRegister />
{/if}
