import { useLingui } from "@lingui/react/macro";

import { Badge } from "@/components/ui/badge";

export function AdminBadge() {
  const { t } = useLingui();
  return (
    <Badge variant="outline" className="border-input">
      {t`Admin`}
    </Badge>
  );
}
