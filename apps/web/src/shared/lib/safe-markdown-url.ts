export function safeUrl(url: string): string {
  const withoutControlCharsAndWhitespace = url.replace(/[\u0000- \u007f-\u009f]/g, "");
  const colon = withoutControlCharsAndWhitespace.indexOf(":");
  const firstDelimiter = withoutControlCharsAndWhitespace.search(/[/?#]/);
  const isRelativeWithoutScheme = colon === -1 || (firstDelimiter !== -1 && colon > firstDelimiter);
  if (isRelativeWithoutScheme) return withoutControlCharsAndWhitespace;
  const scheme = withoutControlCharsAndWhitespace.slice(0, colon).toLowerCase();
  return scheme === "http" || scheme === "https" || scheme === "mailto"
    ? withoutControlCharsAndWhitespace
    : "";
}
