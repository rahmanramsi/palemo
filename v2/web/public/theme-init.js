(function applyStoredPreferencesBeforeFirstPaint() {
  var root = document.documentElement;
  var storageKeys = {
    themeMode: "palemo-theme-mode",
    tone: "palemo-tone",
    locale: "palemo-locale",
    workspaceTabs: "palemo-workspace-tabs",
    sidebar: "palemo-sidebar",
    bootNav: "palemo-boot-nav",
    bootSwitcher: "palemo-boot-switcher",
  };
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
  var defaultTone = "forest";
  function readPreference(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }
  var mode = readPreference(storageKeys.themeMode);
  if (mode !== "light" && mode !== "dark") mode = "system";
  var dark =
    mode === "dark" ||
    (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  root.classList.toggle("dark", dark);

  var tone = readPreference(storageKeys.tone);
  root.setAttribute("data-tone", tones.indexOf(tone) >= 0 ? tone : defaultTone);

  var locale = readPreference(storageKeys.locale);
  if (locale === "en" || locale === "id") root.lang = locale;

  if (readPreference(storageKeys.workspaceTabs) !== "off")
    root.setAttribute("data-workspace-tabs", "on");

  if (readPreference(storageKeys.sidebar) === "collapsed")
    root.setAttribute("data-sidebar", "collapsed");

  var isSignInPage = /^\/(login|onboarding)(\/|$)/.test(window.location.pathname);
  if (!isSignInPage) {
    root.setAttribute("data-boot", "app");
    var path = window.location.pathname;
    var isRecordPage =
      /^\/(tasks|reviews|knowledge|projects|objectives)\/(?!new\/?$|templates(\/|$))[^/]+\/?$/.test(
        path,
      ) ||
      /^\/org\/divisions\/[^/]+\/?$/.test(path) ||
      /^\/division(\/members)?\/?$/.test(path);
    root.setAttribute("data-boot-shape", isRecordPage ? "detail" : "list");
    var pageWithOwnSkeletonLayout = /^\/org\/divisions\/[^/]+\/?$/.test(path)
      ? "division-org"
      : /^\/division(\/members)?\/?$/.test(path)
        ? "division"
        : /^\/overview\/?$/.test(path)
          ? "overview"
          : /^\/objectives\/[^/]+\/?$/.test(path)
            ? "objective"
            : "";
    if (pageWithOwnSkeletonLayout) root.setAttribute("data-boot-page", pageWithOwnSkeletonLayout);
    if (readPreference(storageKeys.bootSwitcher) === "1")
      root.setAttribute("data-boot-switcher", "");
    var lastSessionRoleAndNavCounts =
      /^(admin|manager|supervisor|staff):([1-5]),([0-5]),([0-2])$/.exec(
        readPreference(storageKeys.bootNav) || "",
      );
    if (lastSessionRoleAndNavCounts) {
      root.setAttribute("data-boot-role", lastSessionRoleAndNavCounts[1]);
      root.setAttribute("data-boot-p", lastSessionRoleAndNavCounts[2]);
      root.setAttribute("data-boot-s", lastSessionRoleAndNavCounts[3]);
      root.setAttribute("data-boot-i", lastSessionRoleAndNavCounts[4]);
    }
  }

  var themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) themeColorMeta.setAttribute("content", dark ? "#111713" : "#f3f5f1");
})();
