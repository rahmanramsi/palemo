(function applyStoredPreferencesBeforeFirstPaint() {
  var root = document.documentElement;
  var storageKeys = {
    themeMode: "palemo-theme-mode",
    locale: "palemo-locale",
    sidebar: "palemo-sidebar",
    sidebarConsole: "palemo-sidebar-console",
    bootShell: "palemo-boot-shell",
  };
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

  var locale = readPreference(storageKeys.locale);
  if (locale === "en" || locale === "id") root.lang = locale;

  var isSignInPage = /^\/(login|onboarding)(\/|$)/.test(window.location.pathname);
  if (!isSignInPage) {
    root.setAttribute("data-boot", "app");
    var path = window.location.pathname;
    var isRecordPage =
      /^\/(tasks|reviews|knowledge|projects|kpis|objectives)\/(?!new\/?$)[^/]+\/?$/.test(path);
    root.setAttribute("data-boot-shape", isRecordPage ? "detail" : "list");
    var lastRows = /^(\d{1,2}):(\d{1,2}):(\d{1,2})$/.exec(
      readPreference(storageKeys.bootShell) || "",
    );
    var isConsole = /^\/(admin|users|audit|org|platform)(\/|$)/.test(path);
    var isStrategy =
      /^\/(goals|my-kpis|divisions?|objectives|kpis|scores|overview|workload)(\/|$)/.test(path);
    var isKnowledge = /^\/knowledge(\/|$)/.test(path);
    var rows = lastRows || [null, 5, 4, 4];
    var menuRows = isConsole ? rows[3] : isStrategy ? rows[2] : isKnowledge ? 4 : rows[1];
    root.style.setProperty("--boot-rows", String(Number(menuRows)));
    root.setAttribute("data-boot-space", isConsole ? "console" : "app");
    var savedSidebar = readPreference(isConsole ? storageKeys.sidebarConsole : storageKeys.sidebar);
    root.setAttribute("data-boot-sidebar", savedSidebar === "closed" ? "closed" : "open");
    var isDivisionPage =
      /^\/divisions\/[^/]+\/?$/.test(path) ||
      /^\/(goals|my-kpis|division(\/(map|members|kpis))?)\/?$/.test(path);
    if (isDivisionPage) root.setAttribute("data-boot-page", "division");
  }

  var themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) themeColorMeta.setAttribute("content", dark ? "#0a0a0a" : "#ffffff");
})();
