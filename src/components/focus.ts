"use client";
import { useEffect, useRef, type RefObject } from "react";

const CAN =
  "a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex='-1'])";
const seen = (e: HTMLElement) =>
  e.getClientRects().length > 0 && !e.closest("[inert]") && getComputedStyle(e).visibility !== "hidden";
/** النافذة أو القائمة المفتوحة: زر Tab يدور داخلها بس، وإذا انقفلت يرجع المؤشر للزر اللي فتحها */
export function useTrap(box: RefObject<HTMLElement | null>) {
  const from = useRef<HTMLElement | null>(null);
  if (from.current === null && typeof document !== "undefined")
    from.current = document.activeElement as HTMLElement | null;
  useEffect(() => {
    const back = from.current;
    const key = (e: KeyboardEvent) => {
      const b = box.current;
      if (e.key !== "Tab" || !b) return;
      const l = [...b.querySelectorAll<HTMLElement>(CAN)].filter(seen),
        a = document.activeElement as HTMLElement;
      if (!l.length) return e.preventDefault();
      const out = !b.contains(a),
        edge = e.shiftKey ? l[0] : l[l.length - 1];
      if (out || a === edge) {
        e.preventDefault();
        (e.shiftKey ? l[l.length - 1] : l[0]).focus();
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      if (back?.isConnected && back !== document.body) back.focus({ preventScroll: true });
    };
  }, [box]);
}
