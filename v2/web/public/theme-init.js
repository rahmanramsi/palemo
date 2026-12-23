(function applyStoredPreferencesBeforeFirstPaint() {
  var root = document.documentElement;
  var storageKeys = {
    themeMode: "palemo-theme-mode",
    locale: "palemo-locale",
    tabletPanel: "palemo-tablet-panel",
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
      /^\/(tasks|reviews|knowledge|projects|objectives)\/(?!new\/?$)[^/]+\/?$/.test(path) ||
      /^\/org\/divisions\/[^/]+\/?$/.test(path) ||
      /^\/division(\/members)?\/?$/.test(path);
    root.setAttribute("data-boot-shape", isRecordPage ? "detail" : "list");
    var lastShell = /^(admin|manager|staff):([01])([01])$/.exec(
      readPreference(storageKeys.bootShell) || "",
    );
    var bootRole = lastShell ? lastShell[1] : "";
    var hasOrgSpace = lastShell ? lastShell[2] === "1" : false;
    var hasWork = lastShell ? lastShell[3] === "1" : true;
    var isOrgPath =
      hasOrgSpace &&
      (/^\/(org|users|audit|overview|workload|division|objectives|kpis)(\/|$)/.test(path) ||
        (bootRole === "admin" && /^\/platform(\/|$)/.test(path)));
    var isWorkPath = hasWork && /^\/(tasks|inbox|projects)(\/|$)/.test(path);
    if (isOrgPath) root.setAttribute("data-boot-panel", "org");
    else if (isWorkPath) root.setAttribute("data-boot-panel", "work");
    if (bootRole) root.setAttribute("data-boot-role", bootRole);
    if (readPreference(storageKeys.tabletPanel) === "open")
      root.setAttribute("data-boot-tablet-panel", "");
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
  }

  var themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) themeColorMeta.setAttribute("content", dark ? "#111713" : "#f3f5f1");
})();
