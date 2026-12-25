/** What the assistant needs from an AI service. Another provider is one more file that fits this. */
export type Said =
  | { type: "text"; text: string }
  | {
      type: "call";
      id: string;
      name: string;
      input: unknown;
      /** False when the input arrived damaged. */ whole: boolean;
    }
  | { type: "result"; id: string; text: string; failed?: boolean };
/** One side of the conversation. `raw` is the provider's own form of it, valid only within one question. */
export type Turn = { role: "user" | "assistant"; said: Said[]; raw?: unknown };
export type Tool = { name: string; about: string; schema: object };
export type Usage = { input: number; output: number };
export type Answer = {
  turn: Turn;
  /** `calls`: it wants actions run. `cut`: it ran out of room. `again`: ask it to go on. */
  stop: "end" | "calls" | "cut" | "refused" | "again";
  usage: Usage;
};
export interface AiAdapter {
  ask(q: {
    system: string;
    tools: Tool[];
    turns: Turn[];
    signal?: AbortSignal;
    onText?: (text: string) => void;
  }): Promise<Answer>;
  /** Reads one file into this shape. It is given no actions, so nothing written in the file can make it do anything. */
  read(q: {
    file: { mime: string; body: Buffer };
    task: string;
    schema: object;
    signal?: AbortSignal;
  }): Promise<{ value: unknown; usage: Usage }>;
  /** A tiny question, to see whether the key and the model work. */
  test(): Promise<void>;
}
export type AiProblem = "not_set_up" | "key" | "busy" | "offline" | "refused" | "bad_answer" | "too_long" | "stopped";
export class AiError extends Error {
  constructor(
    public category: AiProblem,
    message: string,
  ) {
    super(message);
  }
}
