import { readdirSync, readFileSync } from "node:fs";
import { basename, extname, join, relative, sep } from "node:path";
import ts from "typescript";
import { isAllowedDirective, NO_COMMENTS_MESSAGE } from "./comment-policy.js";

type Comment = { line: number; text: string };
type Finding = Comment & { path: string };

const skippedDirectories = new Set([
  "node_modules",
  "dist",
  ".bin",
  ".web-dist",
  ".tanstack",
  "research",
  "test-results",
  "playwright-report",
]);

const generatedPaths = ["src/api/generated", "src/routeTree.gen.ts", "src/locales"];

const scriptKinds: Record<string, ts.ScriptKind> = {
  ".ts": ts.ScriptKind.TS,
  ".mts": ts.ScriptKind.TS,
  ".tsx": ts.ScriptKind.TSX,
  ".js": ts.ScriptKind.JS,
  ".mjs": ts.ScriptKind.JS,
  ".cjs": ts.ScriptKind.JS,
  ".json": ts.ScriptKind.JSON,
};

const lintedByEslint = new Set([".ts", ".tsx", ".js", ".mjs"]);

function lineOf(text: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

function scriptComments(path: string, text: string, kind: ts.ScriptKind): Comment[] {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, kind);
  const seen = new Map<number, Comment>();
  const collect = (ranges: ts.CommentRange[] | undefined) => {
    for (const range of ranges ?? []) {
      if (seen.has(range.pos)) continue;
      seen.set(range.pos, {
        line: lineOf(text, range.pos),
        text: text.slice(range.pos, range.end),
      });
    }
  };
  const visit = (node: ts.Node) => {
    if (node.kind === ts.SyntaxKind.JsxText) return;
    const children = node.getChildren(file);
    if (children.length === 0) {
      collect(ts.getLeadingCommentRanges(text, node.getFullStart()));
      collect(ts.getTrailingCommentRanges(text, node.getEnd()));
      return;
    }
    children.forEach(visit);
  };
  visit(file);
  collect(ts.getLeadingCommentRanges(text, file.endOfFileToken.getFullStart()));
  const shebang = ts.getShebang(text);
  return [...seen.values()].filter((c) => !(shebang && c.line === 1 && c.text === shebang));
}

function delimitedComments(text: string, open: string, close: string, quotes: string): Comment[] {
  const out: Comment[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quotes.includes(c)) {
      for (i++; i < text.length && text[i] !== c; i++) if (text[i] === "\\") i++;
      continue;
    }
    if (text.startsWith(open, i)) {
      const end = text.indexOf(close, i + open.length);
      const stop = end < 0 ? text.length : end + close.length;
      out.push({ line: lineOf(text, i), text: text.slice(i, stop) });
      i = stop - 1;
    }
  }
  return out;
}

function shellLineComment(line: string): string | undefined {
  let quote = "";
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (quote === "'") {
      if (c === "'") quote = "";
    } else if (c === "\\") {
      i++;
    } else if (quote === '"') {
      if (c === '"') quote = "";
    } else if (c === "'" || c === '"') {
      quote = c;
    } else if (c === "#" && (i === 0 || " \t;|&(".includes(line[i - 1]!))) {
      return line.slice(i);
    }
  }
  return undefined;
}

const heredocStart = /<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1/;

function shellComments(text: string): Comment[] {
  const out: Comment[] = [];
  let heredocEnd = "";
  text.split("\n").forEach((line, index) => {
    if (heredocEnd) {
      if (line.replace(/^\t+/, "") === heredocEnd) heredocEnd = "";
      return;
    }
    if (index === 0 && line.startsWith("#!")) return;
    const comment = shellLineComment(line);
    if (comment !== undefined) out.push({ line: index + 1, text: comment });
    const code = comment === undefined ? line : line.slice(0, line.length - comment.length);
    const heredoc = heredocStart.exec(code);
    if (heredoc) heredocEnd = heredoc[2]!;
  });
  return out;
}

function commentsOf(path: string, text: string): Comment[] | undefined {
  const extension = extname(path);
  const kind = scriptKinds[extension];
  if (kind !== undefined) return scriptComments(path, text, kind);
  if (extension === ".css") return delimitedComments(text, "/*", "*/", `"'`);
  if (extension === ".html") return delimitedComments(text, "<!--", "-->", "");
  if (extension === ".sh") return shellComments(text);
  return undefined;
}

function isGenerated(root: string, path: string): boolean {
  const rel = relative(root, path).split(sep).join("/");
  return generatedPaths.some((generated) => rel === generated || rel.startsWith(`${generated}/`));
}

function* files(root: string, directory: string): Generator<string> {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (isGenerated(root, path)) continue;
    if (entry.isDirectory()) {
      if (!skippedDirectories.has(entry.name)) yield* files(root, path);
    } else if (entry.isFile()) {
      yield path;
    }
  }
}

function check(roots: string[], skipEslintFiles: boolean): Finding[] {
  const findings: Finding[] = [];
  for (const root of roots) {
    for (const path of files(root, root)) {
      if (basename(path) === "bun.lock") continue;
      if (skipEslintFiles && lintedByEslint.has(extname(path))) continue;
      const comments = commentsOf(path, readFileSync(path, "utf8"));
      for (const comment of comments ?? []) {
        if (!isAllowedDirective(comment.text)) findings.push({ path, ...comment });
      }
    }
  }
  return findings;
}

const args = process.argv.slice(2);
const skipEslintFiles = args.includes("--skip-eslint-files");
const roots = args.filter((arg) => !arg.startsWith("--"));
const findings = check(roots.length > 0 ? roots : ["."], skipEslintFiles);
for (const finding of findings) {
  console.log(`${finding.path}:${finding.line}: ${finding.text.split("\n")[0]}`);
}
if (findings.length > 0) {
  console.error(`check-comments: ${findings.length} comment(s). ${NO_COMMENTS_MESSAGE}`);
  process.exit(1);
}
