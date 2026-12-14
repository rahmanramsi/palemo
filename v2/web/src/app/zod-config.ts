import { z } from "zod/mini";

// Strict CSP (script-src 'self', no 'unsafe-eval'): stop Zod from probing `new Function`, which
// the browser reports as a securitypolicyviolation even though Zod catches the error.
// Must be imported before any schema is parsed (first import in src/main.tsx).
z.config({ jitless: true });
