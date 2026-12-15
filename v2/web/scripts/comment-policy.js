const allowedDirectives = [
  /^\/\/\/ <reference (types|path)="[^"]+" \/>$/,
  /^\/\/ eslint-disable-next-line [a-z0-9@/-]+(, [a-z0-9@/-]+)*$/,
  /^\/\/ @ts-expect-error$/,
];

export const NO_COMMENTS_MESSAGE =
  "Comments are not allowed: make the code explain itself (names, named constants, types, tests).";

export function isAllowedDirective(commentText) {
  return allowedDirectives.some((pattern) => pattern.test(commentText.trimEnd()));
}

export const noCommentsRule = {
  meta: {
    type: "suggestion",
    docs: { description: "Disallow comments except the explicit directive allowlist" },
    schema: [],
  },
  create(context) {
    const source = context.sourceCode;
    return {
      Program() {
        for (const comment of source.getAllComments()) {
          if (comment.type === "Shebang") continue;
          if (isAllowedDirective(source.getText(comment))) continue;
          context.report({ loc: comment.loc, message: NO_COMMENTS_MESSAGE });
        }
      },
    };
  },
};
