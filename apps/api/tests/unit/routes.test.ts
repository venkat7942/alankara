import { expect, it } from "vitest";
import { z } from "zod";
import { routes } from "@/controllers";
import { shapeAnswer, written } from "@alankara/shared/dto/responses";
import { stamp } from "@alankara/shared/dto/rows";

it("every read states what it returns", () => {
  const silent = routes.filter((r) => r.method === "GET" && !r.file && r.response === written && r.path !== "/health");
  expect(silent.map((r) => r.path)).toEqual([]);
});
it("a field that the shape does not list never leaves the server", () => {
  expect(shapeAnswer(z.object({ id: z.string(), at: stamp }), { id: "1", at: new Date(0), secret: "x" })).toEqual({
    id: "1",
    at: "1970-01-01T00:00:00.000Z",
  });
});
it("an answer that does not fit its shape is refused, not sent", () => {
  expect(() => shapeAnswer(z.object({ id: z.string() }), { id: null })).toThrow();
});
