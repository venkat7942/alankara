import { demoAnswers as a, readinessAnswers as r } from "@alankara/shared/dto/demo";
import { route } from "@/middleware/router";
import * as demo from "@/services/demo";
import * as readiness from "@/services/readiness";
import * as v from "@/validators/demo";

const list = [
  route("GET", "/demo", [], "Sample data in a practice database.", null, () => demo.overview(), {
    response: a["/demo"],
  }),
  route("POST", "/demo/preview", [], "What a set of sample data would hold.", v.demoOptions, (c) => demo.look(c.body), {
    response: a["/demo/preview"],
  }),
  route(
    "POST",
    "/demo/batches",
    [],
    "Start a set of sample data.",
    v.demoStart,
    (c) => demo.start(c.actor, c.body.id, c.body.options),
    { response: a["/demo/batches"] },
  ),
  route(
    "POST",
    "/demo/batches/:id/continue",
    [],
    "Make the next part of the sample data.",
    null,
    (c) => demo.carry(c.actor, c.params.id!),
    { response: a["/demo/batches"] },
  ),
  route("GET", "/demo/batches/:id", [], "The records a set made.", null, (c) => demo.records(c.params.id!), {
    response: a["/demo/batches/:id"],
  }),
  route(
    "POST",
    "/demo/batches/:id/reset",
    [],
    "Remove the records of a set, and nothing else.",
    v.demoReset,
    (c) => demo.reset(c.actor, c.params.id!, c.body.with),
    { response: a["/demo/batches/:id/reset"] },
  ),
  route("GET", "/readiness", [], "Earlier readiness checks and simulations.", null, () => readiness.overview(), {
    response: r["/readiness"],
  }),
  route(
    "POST",
    "/readiness/runs",
    [],
    "Check the business. Nothing is changed.",
    v.readiness,
    (c) => readiness.run(c.actor, c.body.kind),
    { response: r["/readiness/runs/:id"] },
  ),
  route("GET", "/readiness/runs/:id", [], "One check with its results.", null, (c) => readiness.result(c.params.id!), {
    response: r["/readiness/runs/:id"],
  }),
  route(
    "POST",
    "/readiness/simulations",
    [],
    "Start the business simulation in a practice database.",
    v.simulation,
    (c) => readiness.simulate(c.actor, c.body.id, c.body.scenarios),
    { response: r["/readiness/runs/:id"] },
  ),
  route(
    "POST",
    "/readiness/simulations/:id/continue",
    [],
    "Play the next scenarios.",
    null,
    (c) => readiness.carryOn(c.actor, c.params.id!),
    { response: r["/readiness/runs/:id"] },
  ),
];
export default list;
