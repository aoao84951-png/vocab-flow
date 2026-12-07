/** True when the touch target sits inside an element that can scroll sideways
 * (e.g. the part tabs). Touch guards must leave such gestures native: cancelling
 * any touchmove of the gesture kills its horizontal pan on mobile browsers. */
export function isInHorizontalScroller(target: EventTarget | null): boolean {
  let element = target instanceof Element ? target : null;
  while (element && element !== document.body && element !== document.documentElement) {
    const overflowX = window.getComputedStyle(element).overflowX;
    if ((overflowX === "auto" || overflowX === "scroll") && element.scrollWidth > element.clientWidth) return true;
    element = element.parentElement;
  }
  return false;
}
