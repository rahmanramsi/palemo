import { useLingui } from "@lingui/react/macro";

export function NotMeasured() {
  const { t } = useLingui();
  return (
    <>
      <span aria-hidden="true">–</span>
      <span className="sr-only">{t`Not measured yet`}</span>
    </>
  );
}
