const SVG_NS = "http://www.w3.org/2000/svg";
const BLOCKED =
  'input, textarea, select, [contenteditable="true"], [role="dialog"], [data-ptr-ignore], [data-ptr-disabled]';

export const PTR_REFRESH_EVENT = "donatshop:refresh";

export type PtrRefreshDetail = {
  waiters: Promise<unknown>[];
  handled: boolean;
};

type Scroller = Window | HTMLElement;

function isElement(value: EventTarget | null): value is Element {
  return typeof Element !== "undefined" && value instanceof Element;
}

function reducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

/** Индикатори pull-to-refresh-и услуби iOS, бе вобастагии китобхона. */
export function initPullToRefresh({
  scroller = window,
  content = null,
  onRefresh,
  onError,
  topOffset = 56,
  threshold = 70,
  max = 120,
  timeout = 15000,
  isDisabled = () => false,
}: {
  scroller?: Scroller;
  content?: HTMLElement | null;
  onRefresh?: () => Promise<void> | void;
  onError?: (error: unknown) => void;
  topOffset?: number;
  threshold?: number;
  max?: number;
  timeout?: number;
  isDisabled?: () => boolean;
} = {}) {
  const isWindow = scroller === window;
  const element = (isWindow
    ? document.scrollingElement || document.documentElement
    : scroller) as HTMLElement;
  const scrollHost = (isWindow ? document.documentElement : scroller) as HTMLElement;
  const reduce = reducedMotion();
  const getTop = () => (isWindow ? window.scrollY || element.scrollTop : element.scrollTop);

  const indicator = document.createElement("div");
  indicator.className = "ptr-ind";
  indicator.setAttribute("aria-hidden", "true");
  indicator.style.top = `${topOffset}px`;

  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "ptr-ios");
  const lines: SVGLineElement[] = [];
  for (let i = 0; i < 12; i += 1) {
    const line = document.createElementNS(SVG_NS, "line");
    line.setAttribute("x1", "12");
    line.setAttribute("y1", "3.5");
    line.setAttribute("x2", "12");
    line.setAttribute("y2", "7.5");
    line.setAttribute("transform", `rotate(${i * 30} 12 12)`);
    svg.appendChild(line);
    lines.push(line);
  }
  indicator.appendChild(svg);
  document.body.appendChild(indicator);

  const live = document.createElement("div");
  live.className = "ptr-live";
  live.setAttribute("role", "status");
  live.setAttribute("aria-live", "polite");
  document.body.appendChild(live);

  scrollHost.classList.add("ptr-scroller");

  let startY: number | null = null;
  let startX = 0;
  let pull = 0;
  let busy = false;
  let crossed = false;

  const ticks = (progress: number) => {
    svg.classList.remove("ptr-spin");
    const count = Math.floor(progress * 12 + 0.0001);
    lines.forEach((line, index) => {
      line.style.opacity = index < count ? "0.9" : "0";
    });
  };

  const spinOn = () => {
    lines.forEach((line, index) => {
      line.style.opacity = String(0.2 + 0.8 * (index / 11));
    });
    if (!reduce) svg.classList.add("ptr-spin");
  };

  const place = (height: number, animate: boolean) => {
    const transition = animate && !reduce ? "transform .25s ease, opacity .2s" : "none";
    indicator.style.transition = transition;
    indicator.style.transform = `translateY(${height - 44}px)`;
    if (content) {
      content.style.transition = animate && !reduce ? "transform .25s ease" : "none";
      content.style.transform = height ? `translateY(${height}px)` : "";
    }
  };

  const run = async () => {
    if (busy || isDisabled()) return;
    busy = true;
    indicator.style.opacity = "1";
    place(56, true);
    spinOn();
    live.textContent = "";
    let timer = 0;
    try {
      const refresh = Promise.resolve(onRefresh?.());
      const deadline = new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error("timeout")), timeout);
      });
      await Promise.race([refresh, deadline]);
      live.textContent = "Маълумот нав шуд";
    } catch (error) {
      live.textContent = "Навсозӣ нашуд";
      onError?.(error);
    } finally {
      window.clearTimeout(timer);
      ticks(0);
      place(0, true);
      indicator.style.opacity = "0";
      busy = false;
    }
  };

  const onStart = (rawEvent: Event) => {
    const event = rawEvent as TouchEvent;
    if (busy || isDisabled() || getTop() > 0) return;
    if (isElement(event.target) && event.target.closest(BLOCKED)) return;
    const touch = event.touches[0];
    if (!touch) return;
    startY = touch.clientY;
    startX = touch.clientX;
    pull = 0;
    crossed = false;
  };

  const onMove = (rawEvent: Event) => {
    const event = rawEvent as TouchEvent;
    if (startY === null || busy) return;
    const touch = event.touches[0];
    if (!touch) return;
    const dy = touch.clientY - startY;
    const dx = touch.clientX - startX;
    if (getTop() > 0 || dy <= 0 || Math.abs(dx) > Math.abs(dy)) {
      if (dy <= 0 || getTop() > 0) startY = null;
      return;
    }
    if (event.cancelable) event.preventDefault();
    pull = Math.min(max, dy * 0.5);
    indicator.style.opacity = String(Math.min(1, pull / 24));
    place(pull, false);
    ticks(Math.min(pull / threshold, 1));
    if (!crossed && pull >= threshold) {
      crossed = true;
      navigator.vibrate?.(10);
    } else if (crossed && pull < threshold) {
      crossed = false;
    }
  };

  const onEnd = () => {
    if (startY === null) return;
    startY = null;
    if (pull >= threshold) void run();
    else {
      place(0, true);
      indicator.style.opacity = "0";
    }
    pull = 0;
  };

  const target: Document | HTMLElement = isWindow ? document : element;
  target.addEventListener("touchstart", onStart, { passive: true });
  target.addEventListener("touchmove", onMove, { passive: false });
  target.addEventListener("touchend", onEnd);
  target.addEventListener("touchcancel", onEnd);

  return {
    refresh: run,
    destroy() {
      target.removeEventListener("touchstart", onStart);
      target.removeEventListener("touchmove", onMove);
      target.removeEventListener("touchend", onEnd);
      target.removeEventListener("touchcancel", onEnd);
      indicator.remove();
      live.remove();
      scrollHost.classList.remove("ptr-scroller");
      if (content) {
        content.style.transform = "";
        content.style.transition = "";
      }
    },
  };
}
