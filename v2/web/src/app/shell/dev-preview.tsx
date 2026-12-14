// Dev-only preview controls (never rendered in production: callers guard with
// import.meta.env.DEV so this module is tree-shaken). Role preview is NOT authorization — it only
// changes which navigation is shown while /me is unavailable; the API still decides everything.
// Labels are deliberately plain English (not Lingui messages), so no dev-only text reaches the
// production message catalogs.
import { useLingui } from "@lingui/react";
import { roleLabels } from "@/app/navigation";
import { useState } from "react";

import { usePreferences } from "@/app/preferences";
import { applyTone, tones, type Tone } from "@/app/preferences-storage";
import { roles, useSession } from "@/app/session";
import { ChoiceGroup } from "@/app/shell/choice-group";

export function DevPreviewControls() {
  const { i18n } = useLingui();
  const { role, isRolePreview, setPreviewRole } = useSession();
  // Tone is a tenant setting (admins: Organization screen). This preview only repaints this tab;
  // nothing is saved, and the next /me load restores the tenant tone.
  const { tone: tenantTone } = usePreferences();
  const [tone, setToneState] = useState<Tone>(tenantTone);
  const setTone = (next: Tone) => {
    setToneState(next);
    applyTone(next);
  };
  return (
    <section
      aria-label="Development preview"
      className="grid gap-4 rounded-xl border border-dashed border-input p-3"
    >
      <p className="text-xs text-muted-foreground">
        Development build only. Previews the navigation; it does not grant access.
      </p>
      {isRolePreview && role && setPreviewRole ? (
        <ChoiceGroup
          label="Role preview"
          value={role}
          onChange={setPreviewRole}
          options={roles.map((value) => ({ value, label: i18n._(roleLabels[value]) }))}
        />
      ) : null}
      <ChoiceGroup
        label="Tone preview"
        value={tone}
        onChange={setTone}
        options={tones.map((value) => ({ value, label: value.replace("_", " ") }))}
      />
    </section>
  );
}
