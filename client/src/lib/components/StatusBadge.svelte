<script lang="ts">
  import { Badge } from "#lib/components/ui/badge/index.js";
  import { statusLabels, statusStyles, type AppStatus } from "#lib/status.js";

  type Props = {
    /** null renders a neutral badge for "not yet set" states. */
    status: AppStatus | null;
    label?: string;
    class?: string;
  };

  let { status, label, class: className }: Props = $props();
</script>

<Badge
  variant={status ? "outline" : "secondary"}
  class={[status && statusStyles[status], className]}
>
  {label ?? (status ? statusLabels[status] : "Not provided")}
</Badge>
