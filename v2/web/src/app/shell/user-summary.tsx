import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";

import { roleLabels } from "@/app/navigation";
import { useSession } from "@/app/session";

const titleOrSuffixNotInitial = /^(?:[IVX]+|jr|sr)\.?$|\./i;
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function firstGrapheme(word: string | undefined): string {
  if (!word) return "";
  for (const { segment } of graphemes.segment(word)) return segment;
  return "";
}

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.filter(
    (word) => /^\p{L}/u.test(word) && !titleOrSuffixNotInitial.test(word),
  );
  const parts = letters.length > 0 ? letters : words;
  const first = firstGrapheme(parts[0]);
  const last = parts.length > 1 ? firstGrapheme(parts.at(-1)) : "";
  return (first + last).toLocaleUpperCase() || "?";
}

export type UserSummary = ReturnType<typeof useUserSummary>;

export function useUserSummary() {
  const { i18n } = useLingui();
  const { t } = useLinguiMacro();
  const { me, role, isRolePreview } = useSession();
  const name =
    me?.user.name || (import.meta.env.DEV && isRolePreview ? "Preview user" : t`Not signed in`);
  const roleName = role ? i18n._(roleLabels[role]) : null;
  const roleText =
    roleName && me?.permissions.manage_platform === true
      ? t`${roleName} · Platform admin`
      : roleName;
  return {
    name,
    email: me?.user.email || null,
    roleText,
    isRolePreview,
    signedIn: me !== null,
    initials: initials(name),
  };
}

export function UserAvatar({ text }: { text: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent font-heading text-xs font-bold text-accent-foreground"
    >
      {text}
    </span>
  );
}
