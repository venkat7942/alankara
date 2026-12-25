"use client";
import { createContext, useContext } from "react";

type Word = { entity: string; status: string; label: string; tone: string };
const Words = createContext<Word[]>([]);
/** Your own status words from Configurations. Only the words and colors change, never what a status allows. */
export const StatusWords = ({ words, children }: { words: Word[]; children: React.ReactNode }) => (
  <Words.Provider value={words}>{children}</Words.Provider>
);
const TONES: Record<string, string> = { plain: "", move: "", wait: "wait", done: "done", stop: "stop" };
export default function StatusPill({
  value,
  entity,
  label,
  tone,
}: {
  value: string;
  entity?: string;
  label: string;
  tone: string;
}) {
  const own = useContext(Words).find((w) => w.entity === entity && w.status === value);
  return <span className={`pill ${own ? TONES[own.tone] : tone}`}>{own?.label ?? label}</span>;
}
