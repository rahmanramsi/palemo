const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

const honorifics = new Set(["prof", "dr", "drs", "dra", "ir", "hj", "h", "kh", "jr", "sr"]);
const romanNumeral = /^[IVX]+$/u;

function firstLetter(word: string): string {
  for (const { segment } of graphemes.segment(word)) {
    if (/^\p{L}/u.test(segment)) return segment;
  }
  return "";
}

function isTitleOrSuffix(word: string): boolean {
  if (word.includes(".")) return true;
  if (romanNumeral.test(word)) return true;
  return honorifics.has(word.toLocaleLowerCase());
}

export function initialsOf(name: string): string {
  const trimmed = name.trim();
  const beforeDegrees = trimmed.split(",")[0]?.trim() || trimmed;
  const words = beforeDegrees.split(/\s+/u).filter(Boolean);
  const nameWords = words.filter((word) => !isTitleOrSuffix(word) && firstLetter(word) !== "");
  const source = nameWords.length > 0 ? nameWords : words;
  const letters = source.map(firstLetter).filter(Boolean);
  const first = letters[0] ?? "";
  const last = letters.length > 1 ? (letters.at(-1) ?? "") : "";
  return (first + last).toLocaleUpperCase() || "?";
}
