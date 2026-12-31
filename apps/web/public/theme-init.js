(function applyStoredPreferencesBeforeFirstPaint() {
  var root = document.documentElement;
  var storageKeys = {
    themeMode: "palemo-theme-mode",
    locale: "palemo-locale",
    sidebar: "palemo-sidebar",
    sidebarTablet: "palemo-tablet-panel",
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
    var lastMenu = /^(\d{1,2}):(\d{1,2}):(\d)$/.exec(readPreference(storageKeys.bootShell) || "");
    var menuRows = lastMenu ? Number(lastMenu[1]) : 5;
    var orgRows = lastMenu ? Number(lastMenu[2]) : 0;
    var taskRows = lastMenu ? Number(lastMenu[3]) : 3;
    var isOrgPath =
      /^\/(org|users|audit|overview|workload|division|objectives|kpis|platform)(\/|$)/.test(path);
    var openRows = /^\/tasks(\/|$)/.test(path) ? taskRows : isOrgPath ? orgRows : 0;
    root.style.setProperty("--boot-menu-rows", String(menuRows));
    root.style.setProperty("--boot-rows", String(menuRows + openRows));
    var isDesktop = window.matchMedia("(min-width: 64rem)").matches;
    var savedSidebar = readPreference(isDesktop ? storageKeys.sidebar : storageKeys.sidebarTablet);
    var sidebarOpen = savedSidebar === "open" || (savedSidebar !== "closed" && isDesktop);
    root.setAttribute("data-boot-sidebar", sidebarOpen ? "open" : "closed");
    var isDivisionPage =
      /^\/org\/divisions\/[^/]+\/?$/.test(path) || /^\/division(\/(members|kpis))?\/?$/.test(path);
    if (isDivisionPage) root.setAttribute("data-boot-page", "division");
  }

  var themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) themeColorMeta.setAttribute("content", dark ? "#0a0a0a" : "#ffffff");
})();
