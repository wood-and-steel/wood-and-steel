import React from "react";
import { flushSync } from "react-dom";

/** Movement (px) before a touch counts as a swipe rather than a tap. */
const SLOP = 6;
/** Downward movement (px) before the browser is kept from scrolling with the touch. */
const CLAIM = 2;
/** Controls a scripted click can't stand in for a tap on: it wouldn't open a select or a keyboard. */
const FIELDS = "input, select, textarea, label";
/** Letting go past this share of the sheet's height closes it... */
const CLOSE_FRACTION = 0.35;
/** ...or past this many px, so a tall sheet doesn't take a whole-screen drag. */
const CLOSE_DISTANCE = 160;
/** A quick flick (px per ms) closes it sooner, once it has moved a little. */
const FLICK_VELOCITY = 0.5;
const FLICK_DISTANCE = 30;
/** Only touch movement this recent (ms) counts toward a flick: drag, pause, let go isn't one. */
const FLICK_WINDOW = 100;
/** Matches the .sheet--dismissing transition in modal.css. */
const DISMISS_MS = 200;

/** Where sheets float in the middle instead of docking to the bottom edge (modal.css). */
const FLOATING = "(min-width: 768px)";

const matches = (query: string) => window.matchMedia?.(query).matches ?? false;

/** Whether anything from the touched element up to the sheet is scrolled down. */
function isScrolled(target: EventTarget | null, sheet: HTMLElement): boolean {
  for (let el = target instanceof Element ? target : null; el; el = el.parentElement) {
    if (el.scrollTop > 0) return true;
    if (el === sheet) break;
  }
  return false;
}

/**
 * On phones, where sheets dock to the bottom edge, lets a swipe down close the sheet: it follows
 * the finger, then slides away, or springs back if let go early. A swipe that starts with the
 * sheet scrolled down scrolls it as usual. Does nothing without onClose.
 *
 * Native listeners, because React's touchmove is passive and can't stop the browser scrolling.
 */
export function useSwipeDownToClose(sheetRef: React.RefObject<HTMLElement>, onClose: (() => void) | undefined): void {
  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;
  const enabled = onClose !== undefined;

  React.useEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet || !enabled) return;

    let start: { x: number; y: number } | null = null;
    let dragging = false;
    /** Whether a move too short to drag was canceled, which may cost a tap its click. */
    let claimed = false;
    let stopFollowing = () => {};
    let recent: { y: number; time: number }[] = [];
    let dismissTimer: ReturnType<typeof setTimeout> | undefined;

    const reset = () => {
      start = null;
      dragging = false;
      claimed = false;
      stopFollowing();
      sheet.classList.remove("sheet--dragging", "sheet--dismissing");
    };

    const onTouchStart = (event: TouchEvent) => {
      if (dismissTimer !== undefined) return;
      reset(); // A second finger ends the swipe
      if (event.touches.length !== 1 || matches(FLOATING) || isScrolled(event.target, sheet)) return;
      // Zoomed in, one finger pans the page
      if ((window.visualViewport?.scale ?? 1) > 1) return;
      const { clientX: x, clientY: y } = event.touches[0];
      start = { x, y };
      recent = [{ y, time: event.timeStamp }];
      if (event.target) followTarget(event.target as Element);
    };

    /**
     * Touch events go to the element first touched even after it's removed (a game update
     * re-rendered the sheet), when they no longer reach the sheet. Listen there too for that case.
     */
    const followTarget = (target: Element) => {
      const ifRemoved = (handler: (event: TouchEvent) => void) => (event: Event) => {
        if (!sheet.contains(target)) handler(event as TouchEvent);
      };
      const listeners = { touchmove: ifRemoved(onTouchMove), touchend: ifRemoved(onTouchEnd), touchcancel: ifRemoved(reset) };
      for (const [type, listener] of Object.entries(listeners)) target.addEventListener(type, listener, { passive: false });
      stopFollowing = () => {
        for (const [type, listener] of Object.entries(listeners)) target.removeEventListener(type, listener);
        stopFollowing = () => {};
      };
    };

    const onTouchMove = (event: TouchEvent) => {
      if (!start) return;
      // A second finger on the backdrop never reaches this sheet's touchstart
      if (event.touches.length !== 1) return reset();
      const { clientX: x, clientY: y } = event.touches[0];
      const down = y - start.y;
      if (!dragging) {
        if (down <= 0 || down <= Math.abs(x - start.x)) {
          // Up or sideways: leave this touch to the browser
          if (Math.hypot(x - start.x, down) >= SLOP) start = null;
          return;
        }
        if (down < CLAIM) return;
        // The browser is already scrolling with this touch, and can't be stopped
        if (!event.cancelable) {
          start = null;
          return;
        }
        if (down < SLOP) {
          // Claim it before the browser starts scrolling; if it ends as a tap, onTouchEnd clicks
          if (!(event.target as Element).closest(FIELDS)) {
            event.preventDefault();
            claimed = true;
          }
          return;
        }
        dragging = true;
        sheet.classList.add("sheet--dragging");
      }
      if (event.cancelable) event.preventDefault();
      recent = [...recent.filter((p) => event.timeStamp - p.time <= FLICK_WINDOW), { y, time: event.timeStamp }];
      sheet.style.setProperty("--sheet-drag-y", `${Math.max(0, down)}px`);
    };

    const onTouchEnd = (event: TouchEvent) => {
      if (start && claimed && !dragging && event.touches.length === 0 && event.cancelable) {
        event.preventDefault(); // So the browser can't click too
        const { clientX, clientY } = event.changedTouches[0];
        reset();
        event.target?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, detail: 1, clientX, clientY }));
        return;
      }
      if (!start || !dragging || event.touches.length > 0) return reset();
      if (event.cancelable) event.preventDefault(); // No click on whatever the swipe began on
      const y = event.changedTouches[0].clientY;
      const distance = y - start.y;
      const from = recent.find((p) => event.timeStamp - p.time <= FLICK_WINDOW);
      const velocity = from ? (y - from.y) / Math.max(1, event.timeStamp - from.time) : 0;
      // Flicking back up is changing your mind, however far down the sheet still is
      const closes =
        (distance >= Math.min(CLOSE_DISTANCE, sheet.offsetHeight * CLOSE_FRACTION) && velocity > -FLICK_VELOCITY) ||
        (distance >= FLICK_DISTANCE && velocity >= FLICK_VELOCITY);
      reset();
      if (!closes) return;
      sheet.classList.add("sheet--dismissing");
      dismissTimer = setTimeout(
        () => {
          dismissTimer = undefined;
          // Synchronously, so the sheet is gone before the reset could show it again. The reset is
          // for a sheet that stays (its close only stepped back).
          flushSync(() => onCloseRef.current?.());
          reset();
        },
        matches("(prefers-reduced-motion: reduce)") ? 0 : DISMISS_MS
      );
    };

    sheet.addEventListener("touchstart", onTouchStart, { passive: true });
    sheet.addEventListener("touchmove", onTouchMove, { passive: false });
    sheet.addEventListener("touchend", onTouchEnd, { passive: false });
    sheet.addEventListener("touchcancel", reset);
    return () => {
      clearTimeout(dismissTimer);
      reset();
      sheet.removeEventListener("touchstart", onTouchStart);
      sheet.removeEventListener("touchmove", onTouchMove);
      sheet.removeEventListener("touchend", onTouchEnd);
      sheet.removeEventListener("touchcancel", reset);
    };
  }, [sheetRef, enabled]);
}
