// Minimal lint (W13): React hooks + React Compiler rules, React.lazy only via lazyWithRetry, and the
// dangerouslySetInnerHTML ban (no exception: SafeMarkdown renders React elements via react-markdown,
// never an HTML string).
// K-UX16 field guard (UX-GUIDELINES.md §8.6 F-2..F-4): outside src/components/ui no native pickers
// and no `rounded-*` overrides on field components.
// No type-aware rules, so the parser runs on the lint-only TypeScript 6 package (W2).
import tsParser from "@typescript-eslint/parser";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";

const noDangerousHtml = {
  selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
  message:
    "dangerouslySetInnerHTML is banned; render user content with LazySafeMarkdown (src/shared/lib/safe-markdown.tsx, W9).",
};

// Component-level code splitting goes through lazyWithRetry (reload once when a deploy removed the
// chunk, re-import on "Try again"); React.lazy alone caches the failure. Only lazy.ts may use it.
const LAZY_FILE = "src/shared/lib/lazy.ts";
const LAZY_MESSAGE = `Use lazyWithRetry from @/shared/lib/lazy (${LAZY_FILE}) instead of React.lazy: it recovers from chunks removed by a deploy.`;
// A selector, not no-restricted-imports + importNames: that rule also flags every
// `import * as React from "react"` (src/components/ui). Selectors can't follow an import binding,
// so any `<x>.lazy` / `<x>["lazy"]` is flagged whatever the namespace/default import is named
// (`R.lazy(…)`, `const l = R.lazy`), and so is pulling `lazy` out of an object
// (`const { lazy } = R`). `import { lazy as l }` is caught by `imported.name`.
const noReactLazyImport = {
  selector: "ImportDeclaration[source.value='react'] > ImportSpecifier[imported.name='lazy']",
  message: LAZY_MESSAGE,
};
const noReactLazyCall = {
  selector:
    "MemberExpression[computed=false][property.name='lazy'], MemberExpression[computed=true][property.value='lazy']",
  message: LAZY_MESSAGE,
};
const noReactLazyDestructure = {
  selector: "VariableDeclarator > ObjectPattern > Property[key.name='lazy']",
  message: LAZY_MESSAGE,
};

const FIELD_GUIDE = "See UX-GUIDELINES.md §8.6 (K-UX16).";

// Field components whose radius comes only from src/components/ui (F-3).
const fieldComponents =
  "/^(Input|Textarea|SelectTrigger|SelectValue|ComboboxInput|ComboboxTrigger|ComboboxChips|ComboboxChipsInput|InputGroup|InputGroupInput|InputGroupTextarea|InputGroupButton|DateField|SelectField|SelectControl|NumberInput)$/";
const fieldClassName = `JSXOpeningElement[name.name=${fieldComponents}] > JSXAttribute[name.name='className']`;
const roundedClass = String.raw`/(^|\s|:)rounded(-|\s|$)/`;
const nativeInputType =
  "JSXOpeningElement[name.name=/^(input|Input|InputGroupInput)$/] > JSXAttribute[name.name='type']";
const nativePickerTypes = "/^(date|time|datetime-local|month|week|color)$/";

const fieldGuard = [
  {
    selector: "JSXOpeningElement[name.name='select']",
    message: `Native <select> is banned: use SelectField/SelectControl (src/shared/forms/select-field.tsx) or a Combobox. ${FIELD_GUIDE}`,
  },
  {
    selector: "JSXOpeningElement[name.name='datalist']",
    message: `<datalist> is banned: use a Combobox (src/components/ui/combobox.tsx). ${FIELD_GUIDE}`,
  },
  // `type="date"`, `type={"date"}`, `type={`month`}` and conditionals: any string under `type`.
  ...["Literal[value=", "TemplateElement[value.raw="].map((node) => ({
    selector: `${nativeInputType} ${node}${nativePickerTypes}]`,
    message: `Native date/time/month/week/color inputs are banned: use DateField (src/shared/pickers/date-field.tsx) or the §8.6 pickers. ${FIELD_GUIDE}`,
  })),
  // `rounded`, `rounded-*` and variants (`md:rounded-none`) in any string under `className`.
  ...["Literal[value=", "TemplateElement[value.raw="].map((node) => ({
    selector: `${fieldClassName} ${node}${roundedClass}]`,
    message: `Do not override rounded-* on field components; the radius comes from src/components/ui (--radius-lg). ${FIELD_GUIDE}`,
  })),
];

export default defineConfig([
  globalIgnores([
    "dist/**",
    "node_modules/**",
    "src/api/generated/**",
    "src/routeTree.gen.ts",
    "src/locales/**/*.{js,ts,mjs}",
  ]),
  {
    files: ["**/*.{ts,tsx,js,mjs}"],
    languageOptions: {
      parser: tsParser,
      parserOptions: { ecmaVersion: "latest", sourceType: "module", ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser },
    },
    linterOptions: { reportUnusedDisableDirectives: "error" },
    plugins: { "react-hooks": reactHooks },
    rules: {
      ...reactHooks.configs.flat["recommended-latest"].rules,
      "no-restricted-syntax": [
        "error",
        noDangerousHtml,
        noReactLazyImport,
        noReactLazyCall,
        noReactLazyDestructure,
      ],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/components/ui/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        noDangerousHtml,
        noReactLazyImport,
        noReactLazyCall,
        noReactLazyDestructure,
        ...fieldGuard,
      ],
    },
  },
  {
    files: [LAZY_FILE],
    rules: {
      "no-restricted-syntax": ["error", noDangerousHtml, ...fieldGuard],
    },
  },
  {
    files: ["*.config.{ts,js}"],
    languageOptions: { globals: { ...globals.node } },
  },
]);
