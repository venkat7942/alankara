"use client";
import { toggleWish, useSaved } from "./saved";
export default function WishButton({ id, name, words }: { id: string; name: string; words?: boolean }) {
  const on = useSaved().wishlist.includes(id);
  return (
    <button
      type="button"
      className={words ? "btn plain" : "s-wish"}
      aria-pressed={on}
      aria-label={words ? undefined : `${on ? "Remove" : "Save"} ${name} ${on ? "from" : "to"} your wishlist`}
      onClick={() => toggleWish(id)}
    >
      <svg viewBox="0 0 24 24" aria-hidden>
        <path d="M12 20 C4 14 3 10 4.5 7 C6.500 3.500 10.500 4.500 12 8 C13.500 4.500 17.500 3.500 19.500 7 C21 10 20 14 12 20 Z" />
      </svg>
      {words && (on ? "In your wishlist" : "Save to wishlist")}
    </button>
  );
}
