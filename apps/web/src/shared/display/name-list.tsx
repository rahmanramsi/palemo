import { useLingui } from "@lingui/react";
import { Fragment } from "react";

const formatters = new Map<string, Intl.ListFormat>();

function listFormat(locale: string): Intl.ListFormat {
  let formatter = formatters.get(locale);
  if (!formatter) {
    formatter = new Intl.ListFormat(locale, { style: "long", type: "conjunction" });
    formatters.set(locale, formatter);
  }
  return formatter;
}

export function NameList({ names }: { names: readonly string[] }) {
  const { i18n } = useLingui();
  const parts = listFormat(i18n.locale).formatToParts(names);
  return (
    <>
      {parts.map((part, index) =>
        part.type === "element" ? (
          <bdi key={`e${index}`}>{part.value}</bdi>
        ) : (
          <Fragment key={`l${index}`}>{part.value}</Fragment>
        ),
      )}
    </>
  );
}
