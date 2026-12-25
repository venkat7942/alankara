"use client";
import { useSyncExternalStore } from "react";
import { send } from "@/client/send";
/** What a visitor keeps in this browser: the cart, the wishlist and the products last seen. No account is needed. */
export type Line = { variant_id: string; quantity: number };
/** The last payment page opened from this cart. `cart` is what it was opened for, so a changed cart gets a new one. */
type Opened = { key: string; cart: string; id: string };
type Saved = { cart: Line[]; wishlist: string[]; seen: string[]; opened: Opened | null };
const EMPTY: Saved = { cart: [], wishlist: [], seen: [], opened: null },
  KEY = "alankara";
let raw: string | null = null,
  now: Saved = EMPTY;
const read = (): Saved => {
  let text: string | null = null;
  try {
    text = localStorage.getItem(KEY);
  } catch {
    // A browser that keeps nothing still has a cart until the page is closed.
    return now;
  }
  if (text !== raw) {
    raw = text;
    try {
      const v = JSON.parse(text ?? "{}");
      now = {
        cart: (Array.isArray(v.cart) ? v.cart : []).filter(
          (l: Line) => typeof l?.variant_id === "string" && l.quantity > 0,
        ),
        wishlist: Array.isArray(v.wishlist) ? v.wishlist : [],
        seen: Array.isArray(v.seen) ? v.seen : [],
        opened: typeof v.opened?.key === "string" ? v.opened : null,
      };
    } catch {
      now = EMPTY;
    }
  }
  return now;
};
const listeners = new Set<() => void>();
const listen = (f: () => void) => {
  listeners.add(f);
  window.addEventListener("storage", f);
  return () => {
    listeners.delete(f);
    window.removeEventListener("storage", f);
  };
};
const keep = (change: Partial<Saved>) => {
  now = { ...read(), ...change };
  try {
    raw = JSON.stringify(now);
    localStorage.setItem(KEY, raw);
  } catch {
    /* See above. */
  }
  listeners.forEach((f) => f());
};
export const useSaved = () => useSyncExternalStore(listen, read, () => EMPTY);
export const setCart = (cart: Line[]) => keep({ cart: cart.filter((l) => l.quantity > 0) });
export const setOpened = (opened: Opened | null) => keep({ opened });
/** After the order exists: the cart it was made from is emptied, a newer one is left alone. */
export const orderMade = (id: string) => {
  if (read().opened?.id === id) keep({ cart: [], opened: null });
};
/** Adds to what is already there, up to what may be sold. Says how many are in the cart now. */
export function addToCart(variant_id: string, quantity: number, most: number) {
  const cart = read().cart,
    before = cart.find((l) => l.variant_id === variant_id)?.quantity ?? 0,
    total = Math.min(before + quantity, most);
  setCart(
    before
      ? cart.map((l) => (l.variant_id === variant_id ? { ...l, quantity: total } : l))
      : [...cart, { variant_id, quantity: total }],
  );
  return { total, added: total - before };
}
export const toggleWish = (id: string) => {
  const w = read().wishlist;
  keep({ wishlist: w.includes(id) ? w.filter((x) => x !== id) : [id, ...w].slice(0, 60) });
};
export const saw = (id: string) => keep({ seen: [id, ...read().seen.filter((x) => x !== id)].slice(0, 12) });
export const cardsOf = <T>(ids: string[]) => send<T>("GET", `/site/cards?ids=${ids.join(",")}`);
