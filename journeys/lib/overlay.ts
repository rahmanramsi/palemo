export function overlayInit(): void {
  type State = { caption: string; mobile: boolean };
  type Api = {
    setCaption: (text: string) => void;
    banner: (text: string, ok: boolean) => void;
    move: (x: number, y: number, down: boolean) => void;
    release: () => void;
  };
  const w = window as unknown as Window & {
    __jrn?: Api;
    __jrnState?: () => Promise<State>;
  };
  if (w.__jrn) return;

  const ignoreCrossOriginFrame = () => undefined;
  const isInsideIframe = window.top !== window;
  if (isInsideIframe) {
    const forwardPointerToTopWindowOffsetByFrame = (e: PointerEvent, down: boolean) => {
      try {
        const fe = window.frameElement as HTMLElement | null;
        const top = window.top as unknown as { __jrn?: Api } | null;
        if (!fe || !top?.__jrn) return;
        const r = fe.getBoundingClientRect();
        top.__jrn.move(r.left + e.clientX, r.top + e.clientY, down);
      } catch {
        ignoreCrossOriginFrame();
      }
    };
    window.addEventListener("pointermove", (e) => forwardPointerToTopWindowOffsetByFrame(e, false), true);
    window.addEventListener("pointerdown", (e) => forwardPointerToTopWindowOffsetByFrame(e, true), true);
    window.addEventListener(
      "pointerup",
      () => {
        try {
          (window.top as unknown as { __jrn?: Api } | null)?.__jrn?.release();
        } catch {
          ignoreCrossOriginFrame();
        }
      },
      true,
    );
    return;
  }

  const css = `
  #jrn-caption{position:fixed;z-index:2147483646;pointer-events:none;box-sizing:border-box;
    font:600 15px/1.35 -apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#fff;
    background:rgba(10,10,10,.9);border:2px solid #ffd43b;border-radius:10px;padding:8px 12px;
    max-width:min(540px,46vw);box-shadow:0 4px 18px rgba(0,0,0,.35);letter-spacing:.1px}
  #jrn-caption b{color:#ffd43b;font-weight:800}
  #jrn-caption.pos-a{right:16px;bottom:16px;left:auto;top:auto}
  #jrn-caption.pos-b{left:16px;top:16px;right:auto;bottom:auto}
  #jrn-caption.m{font-size:13px;max-width:none;left:8px;right:8px;padding:6px 10px}
  #jrn-caption.m.pos-a{bottom:84px;top:auto}
  #jrn-caption.m.pos-b{top:64px;bottom:auto}
  #jrn-caption:empty{display:none}
  #jrn-dot{position:fixed;z-index:2147483647;pointer-events:none;width:22px;height:22px;
    margin:-11px 0 0 -11px;border-radius:50%;background:rgba(255,59,48,.55);
    border:3px solid #fff;box-shadow:0 0 0 2px rgba(255,59,48,.95),0 2px 6px rgba(0,0,0,.4);
    left:-100px;top:-100px;transition:transform .09s ease-out,background-color .09s ease-out}
  #jrn-dot.down{transform:scale(.68);background:rgba(255,59,48,.92)}
  .jrn-ripple{position:fixed;z-index:2147483647;pointer-events:none;width:22px;height:22px;
    margin:-11px 0 0 -11px;border-radius:50%;border:4px solid rgba(255,59,48,.95);
    animation:jrn-rip .7s ease-out forwards}
  @keyframes jrn-rip{from{transform:scale(.6);opacity:1}to{transform:scale(3.4);opacity:0}}
  #jrn-banner{position:fixed;z-index:2147483647;pointer-events:none;left:50%;top:50%;
    transform:translate(-50%,-50%);width:max-content;max-width:88vw;box-sizing:border-box;padding:22px 34px;
    border-radius:16px;color:#fff;text-align:center;
    font:800 40px/1.2 -apple-system,"Segoe UI",Roboto,Arial,sans-serif;
    box-shadow:0 10px 40px rgba(0,0,0,.45);border:4px solid #fff}
  #jrn-banner small{display:block;margin-top:8px;font:600 18px/1.35 -apple-system,"Segoe UI",Roboto,Arial,sans-serif;
    overflow-wrap:anywhere}
  #jrn-banner.ok{background:#11823b}
  #jrn-banner.bad{background:#c4231b}
  #jrn-banner.m{font-size:28px;padding:16px 18px}
  #jrn-banner.m small{font-size:14px}`;

  let cspAllowedConstructedSheet: CSSStyleSheet | null = null;
  let caption: HTMLDivElement | null = null;
  let dot: HTMLDivElement | null = null;
  let mobile = false;
  let pending = "";
  let lastX = -100;
  let lastY = -100;

  const root = () => document.documentElement;

  const ensure = () => {
    if (!document.documentElement) return false;
    if (!cspAllowedConstructedSheet) {
      cspAllowedConstructedSheet = new CSSStyleSheet();
      cspAllowedConstructedSheet.replaceSync(css);
    }
    if (!document.adoptedStyleSheets.includes(cspAllowedConstructedSheet))
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, cspAllowedConstructedSheet];
    if (!caption || !caption.isConnected) {
      caption = document.createElement("div");
      caption.id = "jrn-caption";
      caption.className = "pos-a" + (mobile ? " m" : "");
      caption.setAttribute("aria-hidden", "true");
      root().appendChild(caption);
      render(pending);
    }
    if (!dot || !dot.isConnected) {
      dot = document.createElement("div");
      dot.id = "jrn-dot";
      dot.setAttribute("aria-hidden", "true");
      dot.style.left = lastX + "px";
      dot.style.top = lastY + "px";
      root().appendChild(dot);
    }
    return true;
  };

  const render = (text: string) => {
    pending = text;
    if (!caption) return;
    caption.textContent = "";
    if (!text) return;
    const highlightedPrefixEnd = text.indexOf(" — ");
    if (highlightedPrefixEnd > 0) {
      const b = document.createElement("b");
      b.textContent = text.slice(0, highlightedPrefixEnd);
      caption.append(b, document.createTextNode(text.slice(highlightedPrefixEnd)));
    } else caption.textContent = text;
  };

  const jumpCaptionToOtherCornerWhenPointerNear = (x: number, y: number) => {
    if (!caption || !caption.textContent) return;
    const r = caption.getBoundingClientRect();
    const nearPx = 28;
    if (x >= r.left - nearPx && x <= r.right + nearPx && y >= r.top - nearPx && y <= r.bottom + nearPx) {
      const toB = caption.classList.contains("pos-a");
      caption.classList.toggle("pos-a", !toB);
      caption.classList.toggle("pos-b", toB);
    }
  };

  const move = (x: number, y: number, down: boolean) => {
    if (!ensure()) return;
    lastX = x;
    lastY = y;
    jumpCaptionToOtherCornerWhenPointerNear(x, y);
    if (dot) {
      dot.style.left = x + "px";
      dot.style.top = y + "px";
    }
    if (down) {
      dot?.classList.add("down");
      const r = document.createElement("div");
      r.className = "jrn-ripple";
      r.style.left = x + "px";
      r.style.top = y + "px";
      root().appendChild(r);
      setTimeout(() => r.remove(), 750);
    }
  };

  const pressVisibleMs = 170;
  const release = () => {
    const pressed = dot;
    setTimeout(() => pressed?.classList.remove("down"), pressVisibleMs);
  };

  const api: Api = {
    setCaption(text) {
      ensure();
      render(text);
    },
    banner(text, ok) {
      ensure();
      document.getElementById("jrn-banner")?.remove();
      const b = document.createElement("div");
      b.id = "jrn-banner";
      b.className = (ok ? "ok" : "bad") + (mobile ? " m" : "");
      const nl = text.indexOf("\n");
      b.textContent = nl < 0 ? text : text.slice(0, nl);
      if (nl >= 0) {
        const s = document.createElement("small");
        s.textContent = text.slice(nl + 1);
        b.appendChild(s);
      }
      root().appendChild(b);
    },
    move,
    release,
  };
  w.__jrn = api;

  window.addEventListener("pointermove", (e) => move(e.clientX, e.clientY, false), true);
  window.addEventListener("pointerdown", (e) => move(e.clientX, e.clientY, true), true);
  window.addEventListener("pointerup", release, true);
  window.addEventListener("pointercancel", release, true);

  const boot = () => {
    ensure();
    w.__jrnState?.()
      .then((s) => {
        mobile = s.mobile;
        if (caption) caption.className = (caption.classList.contains("pos-b") ? "pos-b" : "pos-a") + (mobile ? " m" : "");
        render(s.caption);
      })
      .catch(() => undefined);
    const reattachIfAppReplacesHtmlChildren = () => {
      if (!caption?.isConnected || !dot?.isConnected) ensure();
    };
    new MutationObserver(reattachIfAppReplacesHtmlChildren).observe(document.documentElement, { childList: true });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
}
