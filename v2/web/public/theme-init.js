// Applies cached UI preferences to <html> before first paint (UX §4.4, K-UX5).
// Loaded as a blocking classic script from index.html: CSP script-src 'self' allows it, no inline
// script or hash needed. Only non-sensitive UI preferences are read; unknown values are ignored.
// Keep the keys and allowlists in sync with src/app/preferences-storage.ts.
(function () {
  var root = document.documentElement;
  function read(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }
  var mode = read("palemo-theme-mode");
  if (mode !== "light" && mode !== "dark") mode = "system";
  var dark =
    mode === "dark" ||
    (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  root.classList.toggle("dark", dark);

  var tones = [
    "forest",
    "ocean",
    "indigo",
    "terracotta",
    "slate",
    "gradient_aurora",
    "gradient_ocean",
    "gradient_sunset",
  ];
  var tone = read("palemo-tone");
  root.setAttribute("data-tone", tones.indexOf(tone) >= 0 ? tone : "forest");

  var locale = read("palemo-locale");
  if (locale === "en" || locale === "id") root.lang = locale;

  // Collapsed sidebar (lg icon rail), toggled by Mod+B (src/app/shell/sidebar-tooltip-nav.tsx).
  if (read("palemo-sidebar") === "collapsed") root.setAttribute("data-sidebar", "collapsed");

  // Signed-in screens: show the static shell skeleton (index.html #boot-shell, base.css) until
  // React renders the shell, also while GET /me is slow (D-25, F-r3-043). Not on sign-in pages.
  if (!/^\/(login|onboarding)(\/|$)/.test(window.location.pathname)) {
    root.setAttribute("data-boot", "app");
    // Route-shaped skeleton (D-25, F-r5-012): record pages get the detail frame's shape
    // (breadcrumb, title, facts, main + aside), every other page a list shape.
    var path = window.location.pathname;
    var detail =
      /^\/(tasks|reviews|knowledge|projects|objectives)\/(?!new\/?$|templates(\/|$))[^/]+\/?$/.test(
        path,
      ) ||
      /^\/org\/divisions\/[^/]+\/?$/.test(path) ||
      /^\/division(\/members)?\/?$/.test(path);
    root.setAttribute("data-boot-shape", detail ? "detail" : "list");
    // Pages whose loaded layout differs from the generic shape (F-r8-010): a division's sibling
    // pages (3 facts at most, vision/mission, sibling links, no aside), an objective (two meta
    // lines and the action row on phones, four facts) and the overview (controls, cards, table).
    var page = /^\/org\/divisions\/[^/]+\/?$/.test(path)
      ? "division-org"
      : /^\/division(\/members)?\/?$/.test(path)
        ? "division"
        : /^\/overview\/?$/.test(path)
          ? "overview"
          : /^\/objectives\/[^/]+\/?$/.test(path)
            ? "objective"
            : "";
    if (page) root.setAttribute("data-boot-page", page);
    // The division switcher under the title (users with several own divisions), last seen state.
    if (read("palemo-boot-switcher") === "1") root.setAttribute("data-boot-switcher", "");
    // Role and nav item counts of the last session (src/app/shell/sidebar.tsx): the skeleton nav
    // reserves the real rows; without them it keeps its default four rows.
    var nav = /^(admin|manager|supervisor|staff):([1-5]),([0-5]),([0-2])$/.exec(
      read("palemo-boot-nav") || "",
    );
    if (nav) {
      root.setAttribute("data-boot-role", nav[1]);
      root.setAttribute("data-boot-p", nav[2]);
      root.setAttribute("data-boot-s", nav[3]);
      root.setAttribute("data-boot-i", nav[4]);
    }
  }

  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", dark ? "#111713" : "#f3f5f1");
})();
