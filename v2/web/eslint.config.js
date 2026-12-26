import tsParser from "@typescript-eslint/parser";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import { noCommentsRule } from "./scripts/comment-policy.js";

const noDangerousHtml = {
  selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
  message:
    "dangerouslySetInnerHTML is banned; render user content with LazySafeMarkdown (src/shared/lib/safe-markdown.tsx, W9).",
};

const LAZY_FILE = "src/shared/lib/lazy.ts";
const LAZY_MESSAGE = `Use lazyWithRetry from @/shared/lib/lazy (${LAZY_FILE}) instead of React.lazy: it recovers from chunks removed by a deploy.`;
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

const localRules = { rules: { "no-comments": noCommentsRule } };

const FIELD_GUIDE = "See v2/docs/design/fields-and-pickers.md.";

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
  ...["Literal[value=", "TemplateElement[value.raw="].map((node) => ({
    selector: `${nativeInputType} ${node}${nativePickerTypes}]`,
    message: `Native date/time/month/week/color inputs are banned: use DateField (src/shared/pickers/date-field.tsx) or the §8.6 pickers. ${FIELD_GUIDE}`,
  })),
  ...["Literal[value=", "TemplateElement[value.raw="].map((node) => ({
    selector: `${fieldClassName} ${node}${roundedClass}]`,
    message: `Do not override rounded-* on field components; the radius comes from src/components/ui (--radius-lg). ${FIELD_GUIDE}`,
  })),
];

const pageHeadingGuard = {
  selector: "JSXOpeningElement[name.name='h1']",
  message:
    "Pages get their title and bar from PageFrame (src/shared/components/page-frame.tsx). See v2/docs/design/navigation-pages-and-settings.md.",
};
const PAGE_HEADING_FILES = [
  "src/shared/components/page-frame.tsx",
  "src/shared/detail/detail-{page,states}.tsx",
  "src/features/tasks/detail/task-skeleton.tsx",
  "src/features/tasks/inline/task-title-editor.tsx",
  "src/features/knowledge/{canvas/page,phone}/*.tsx",
  "src/features/ecopa/components/{login,onboarding}-page.tsx",
  "src/app/{access,error}-pages.tsx",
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
    plugins: { "react-hooks": reactHooks, local: localRules },
    rules: {
      ...reactHooks.configs.flat["recommended-latest"].rules,
      "local/no-comments": "error",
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
        pageHeadingGuard,
      ],
    },
  },
  {
    files: PAGE_HEADING_FILES,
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
