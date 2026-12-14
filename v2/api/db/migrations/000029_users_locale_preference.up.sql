-- 000029 "follow the browser language" (F-after-028).
--
-- users.locale stays NOT NULL (the last chosen locale, default 'en'), so no query that reads it
-- changes. locale_follow_browser = true means the user cleared the override (PATCH /me
-- {"locale": null}): Me.locale_preference is null and Me.locale is resolved from the request's
-- Accept-Language (en/id, fallback en). Existing users keep their stored locale (false).
-- Adding a NOT NULL column with a constant default is catalog-only (no table rewrite).
SET LOCAL lock_timeout = '5s';

ALTER TABLE users ADD COLUMN locale_follow_browser boolean NOT NULL DEFAULT false;
