<script lang="ts">
  type Props = {
    value: string | number;
    label: string;
    style: string;
  };

  let { value, label, style }: Props = $props();
</script>

<div class={["rounded-lg border py-3 text-center sm:py-4", style]}>
  <div class="text-2xl leading-tight font-semibold tabular-nums sm:text-3xl">
    {value}
  </div>
  <div class="mt-0.5 text-xs font-medium sm:text-sm">{label}</div>
</div>
