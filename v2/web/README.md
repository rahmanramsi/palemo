# Palemo v2 web

React SPA for Palemo v2. Decisions live in [PLAN.md](PLAN.md); UI rules in
[UX-GUIDELINES.md](UX-GUIDELINES.md). Full Bun (W14): Node, npm, npx, pnpm and yarn are not used.

## Commands

| Command | What it does |
|---|---|
| `bun install` | Install dependencies (lockfile `bun.lock`) |
| `bun run dev` | Vite dev server; `/api` is proxied to the Go API |
| `bun run build` | Production build (`dist/`) |
| `bun run preview` | Serve `dist/` with the production CSP header |
| `bun run typecheck` | TypeScript 7 (`tsc --noEmit`) |
| `bun run lint` | Minimal ESLint (React hooks + React Compiler rules, `dangerouslySetInnerHTML` ban) |
| `bun run format` / `format:check` | Prettier |
| `bun run i18n:extract` | Extract Lingui messages into `src/locales/{en,id}/messages.po` |
| `bun run i18n:compile` | Optional: compile catalogs to TS (the Vite plugin compiles `.po` on import) |
| `bun run api:generate` | Orval: regenerate `src/api/generated/` from `../api/openapi.yaml` |

Dev proxy target: `PALEMO_API_URL` (default `http://127.0.0.1:8081`, the `HTTP_ADDR` in
`v2/api/.env.example`). `changeOrigin` is off so the API sees the browser's real `Origin` and
`Sec-Fetch-Site` (CSRF protection without tokens, PLAN §3).

## TypeScript 7 and the lint parser (W2)

- `typescript7` (alias of `typescript@7.0.2`) is the type checker; `bun run typecheck` calls it.
- `typescript` (6.0.3) exists only because `@typescript-eslint/parser` 8.75 requires
  `typescript >=4.8.4 <6.1.0` and TS 7.0 has no JS API. Consequently `node_modules/.bin/tsc` is
  TS 6; always use `bun run typecheck`. Editors also pick TS 6 from `node_modules/typescript`
  unless pointed at `node_modules/typescript7`.
- When typescript-eslint supports TS 7.1+, drop the alias and make `typescript` 7.x.

## Production Content Security Policy

The Go API serves `index.html` (with `Cache-Control: no-cache`) and must send:

```
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self';
  font-src 'self'; connect-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none';
  form-action 'self'; frame-ancestors 'none'
```

(one line in the real header) plus `X-Content-Type-Options: nosniff` and
`Referrer-Policy: strict-origin-when-cross-origin`. Hashed assets under `/assets/` get
`Cache-Control: public, max-age=31536000, immutable`. The same CSP string is in `vite.config.ts`
(`preview.headers`) so `bun run preview` reproduces it; keep both in sync.

What makes this strict policy work:

- `index.html` has no inline script or style; `build.assetsInlineLimit: 0` keeps assets out of
  `data:` URIs, so `img-src`/`font-src` need no `data:`.
- Fonts are self-hosted (`@fontsource-variable/dm-sans`, `@fontsource-variable/manrope`); no font CDN.
- **No `style-src 'unsafe-inline'` is needed.** Base UI injects exactly one inline `<style>`
  element (`.base-ui-disable-scrollbar`, used by ScrollArea and Select). `src/app/App.tsx` wraps
  the app in `<CSPProvider disableStyleElements>` and `src/styles/globals.css` defines that rule.
  Other dynamic styles (positioning, CSS variables for toasts/drawers) are set through React's
  `style` prop, i.e. the CSSOM, which CSP does not restrict.
- **No `'unsafe-eval'`.** Zod 4 probes `new Function` for its JIT, which the browser reports as a
  violation; `src/app/zod-config.ts` sets `z.config({ jitless: true })` before any parsing.
- Verified 2026-12-11 in headless Chromium against `bun run preview`: tooltip, dropdown menu,
  sheet, drawer, toast, scroll area, fonts and locale loading produced zero
  `securitypolicyviolation` events and zero inline `<style>` elements.
- Not yet enforced: `require-trusted-types-for 'script'` (PLAN W9/React 19.3 Trusted Types);
  add it once `SafeMarkdown` exists and has been tested under it.
- Vite's dev server injects inline styles for HMR; the CSP applies to production only.

## Layout

See PLAN.md §5. shadcn/ui components (Base UI flavor, style `base-nova`) are in
`src/components/ui/` (add more with `bunx --bun shadcn@latest add <name>`); `@/lib/utils`
exports `cn`. Toasts use the shadcn Base UI `toast` component and drawers the Base UI `drawer`
(no Sonner, no Vaul).

## API client (Orval 8)

- `bun run api:generate` reads `../api/openapi.yaml` (owned by v2/api, never edited here) and writes
  `src/api/generated/` (tags-split): `endpoints/<tag>/<tag>.ts` (fetch functions + TanStack Query v5
  hooks), `model/` (types) and `zod/<tag>/<tag>.zod.ts` (Zod schemas). The output is committed and
  excluded from Prettier and ESLint; regenerate instead of editing.
- Every call goes through the mutator `src/api/client.ts` (`apiFetch`): same origin, URLs already
  prefixed with `/api/v1` from the spec `servers`, `credentials: 'same-origin'`, no CSRF token,
  success = resource itself, 204/202 = `undefined`. Non-2xx → `ApiError` (`status`, `code`,
  `title`, `detail`, `type`, `requestId`, `errors[]`, `retryAfter`); branch/translate on `code`.
- Queries receive TanStack's `signal` automatically (generated `queryFn: ({ signal }) => …`).
- `Idempotency-Key` / `If-Match` are typed `headers` in mutation variables (Orval `headers: true`).
  Use `idempotencyKeyHolder()` (one key per user action, reused on retry, `reset()` after success or
  payload change) and `ifMatch(version)`. See the header comment in `src/api/client.ts`.
- Browser errors: `src/app/error-reporter.ts` — `installErrorReporter()` (call once in
  `src/main.tsx`) and `reportError(error)` (React error boundary). Posts to
  `/api/v1/client-errors`; max 5/min, each distinct error once per page load, pathname only with IDs
  replaced by `:id`, emails/long numbers/URL queries scrubbed; skips aborts and 4xx `ApiError`s.
  `app_version` comes from `VITE_APP_VERSION` (falls back to the Vite mode).
