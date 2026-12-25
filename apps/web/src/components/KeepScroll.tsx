"use client";
import { useEffect } from "react";
/** Coming back to a list by its Back link lands where you left it. */
export default function KeepScroll() {
  useEffect(() => {
    const key = `scroll:${location.pathname}${location.search}`,
      was = Number(sessionStorage.getItem(key));
    if (was) window.scrollTo(0, was);
    const keep = () => sessionStorage.setItem(key, String(window.scrollY));
    window.addEventListener("scroll", keep, { passive: true });
    return () => window.removeEventListener("scroll", keep);
  }, []);
  return null;
}
