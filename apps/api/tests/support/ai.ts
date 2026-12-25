/**
 * Plays the AI service for tests, in its own stream format. It understands nothing: each test says what the model would
 * answer, so what is tested is everything around the model. It refuses requests that the real service would refuse.
 */
import type http from "node:http";

type Block = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type Asked = {
  system: string;
  tools: Block[];
  messages: { role: string; content: Block[] }[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [k: string]: any;
};
export type Reply = {
  text?: string;
  calls?: { name: string; input?: object | string }[];
  stop?: string;
  /** Answers with this problem in place of an answer. */
  status?: number;
  /** The connection breaks in the middle. */
  breaks?: boolean;
  /** Milliseconds between the first and the second half of the text. */
  slow?: number;
};
export class Ai {
  /** What to answer next, in order. A function sees the question first. */
  script: (Reply | ((q: Asked) => Reply))[] = [];
  asked: Asked[] = [];
  private n = 0;
  private wrong(q: Asked): string {
    if (!q.model || !q.max_tokens) return "model and max_tokens are required";
    if (q.messages[0]?.role !== "user") return "the first message must be from the user";
    for (const t of q.tools ?? []) {
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(t.name) || t.input_schema?.type !== "object") return `tool ${t.name}`;
    }
    for (const [i, m] of q.messages.entries()) {
      if (typeof m.content !== "string" && !m.content.length) return `message ${i} is empty`;
      if (typeof m.content === "string") continue;
      if (m.content.some((b) => b.type === "text" && !b.text.trim())) return `message ${i} has empty text`;
      const calls = m.content.filter((b) => b.type === "tool_use").map((b) => b.id),
        next = q.messages[i + 1]?.content,
        given = Array.isArray(next) ? next.filter((b) => b.type === "tool_result").map((b) => b.tool_use_id) : [];
      if (calls.some((id) => !given.includes(id))) return `message ${i} has a tool_use without its result`;
      const before = q.messages[i - 1]?.content;
      for (const r of m.content.filter((b) => b.type === "tool_result"))
        if (!Array.isArray(before) || !before.some((b) => b.type === "tool_use" && b.id === r.tool_use_id))
          return `message ${i} has a result without its tool_use`;
    }
    return "";
  }
  async answer(request: http.IncomingMessage, body: Buffer, s: http.ServerResponse) {
    const q = JSON.parse(body.toString()) as Asked,
      problem = (status: number, message: string) => {
        s.writeHead(status, { "content-type": "application/json" });
        s.end(JSON.stringify({ type: "error", error: { type: "test", message } }));
      };
    if (request.headers.authorization !== "Bearer sk-ai-test") return problem(401, "invalid key");
    const wrong = this.wrong(q);
    if (wrong) return problem(400, wrong);
    this.asked.push(q);
    const next = this.script.shift(),
      r = typeof next === "function" ? next(q) : (next ?? { text: "(The test has no answer for this.)" });
    if (r.status) return problem(r.status, "test problem");
    const blocks: Block[] = [
        ...(r.text ? [{ type: "text", text: r.text }] : []),
        ...(r.calls ?? []).map((c) => ({
          type: "tool_use",
          id: `toolu_${++this.n}`,
          name: c.name,
          input: c.input ?? {},
        })),
      ],
      stop = r.stop ?? (r.calls ? "tool_use" : "end_turn"),
      head = {
        id: `msg_${++this.n}`,
        type: "message",
        role: "assistant",
        model: q.model,
        content: [] as Block[],
        stop_reason: null as string | null,
        stop_sequence: null,
        usage: { input_tokens: 100, output_tokens: 1 },
      };
    if (!q.stream) {
      s.writeHead(200, { "content-type": "application/json" });
      return s.end(JSON.stringify({ ...head, content: blocks, stop_reason: stop }));
    }
    s.writeHead(200, { "content-type": "text/event-stream" });
    const send = (type: string, data: object) =>
      s.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    send("message_start", { message: head });
    for (const [index, b] of blocks.entries()) {
      if (b.type === "text") {
        send("content_block_start", { index, content_block: { type: "text", text: "" } });
        const half = Math.ceil(b.text.length / 2);
        send("content_block_delta", { index, delta: { type: "text_delta", text: b.text.slice(0, half) } });
        if (r.breaks) return s.destroy();
        if (r.slow) await new Promise((x) => setTimeout(x, r.slow));
        send("content_block_delta", { index, delta: { type: "text_delta", text: b.text.slice(half) } });
      } else {
        send("content_block_start", { index, content_block: { ...b, input: {} } });
        const json = typeof b.input === "string" ? b.input : JSON.stringify(b.input);
        send("content_block_delta", { index, delta: { type: "input_json_delta", partial_json: json } });
      }
      send("content_block_stop", { index });
    }
    send("message_delta", { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 20 } });
    send("message_stop", {});
    s.end();
  }
}
