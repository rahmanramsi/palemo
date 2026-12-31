import { numberings, type Numbering } from "@/features/knowledge/document/editor/canonical";
import { cssOf } from "@/features/knowledge/document/editor/pasted-look";

const romanDigits: Readonly<Record<string, number>> = { i: 1, v: 5, x: 10, l: 50, c: 100 };

function romanNumber(text: string): number {
  return [...text].reduce((sum, digit, i, all) => {
    const value = romanDigits[digit] ?? 0;
    return value < (romanDigits[all[i + 1] ?? ""] ?? 0) ? sum - value : sum + value;
  }, 0);
}

export function numberingOf(marker: string): { numbering: Numbering; start: number } | null {
  const letters = /^\s*\(?([a-z]+)[.)]/i.exec(marker)?.[1];
  if (!letters) return null;
  const lower = letters.toLowerCase();
  const letterCase = letters === lower ? "lower" : "upper";
  const isRoman = lower === "i" || (lower.length > 1 && /^[ivxlc]+$/.test(lower));
  if (isRoman) return { numbering: `${letterCase}-roman`, start: romanNumber(lower) };
  return { numbering: `${letterCase}-alpha`, start: lower.charCodeAt(0) - 96 };
}

const TYPE_NUMBERING: Readonly<Record<string, Numbering>> = {
  a: "lower-alpha",
  A: "upper-alpha",
  i: "lower-roman",
  I: "upper-roman",
};

export function numberingFor(list: Element): Numbering | null {
  const styles = [list, ...list.children]
    .slice(0, 2)
    .map((element) => cssOf(element).get("list-style-type")?.replace("latin", "alpha"));
  return (
    numberings.find((one) => one === list.getAttribute("data-numbering") || styles.includes(one)) ??
    TYPE_NUMBERING[list.getAttribute("type") ?? ""] ??
    null
  );
}
