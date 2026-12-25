"use client";
import type { Answer } from "@alankara/shared/dto/answers";
import type { Values } from "@alankara/shared/utilities/fields";
import { detailFacts, withDetail } from "./details";
import DetailsForm from "./DetailsForm";
import type { FormStep } from "./DraftSteps";

/** The step with your own fields from Configurations. It is left out while there are none. */
export const detailsStep = <D extends { details: Values }>(config: Answer<"/config/:entity">): FormStep<D>[] =>
  config.fields.some((f) => f.active)
    ? [
        {
          key: "details",
          label: "Details",
          optional: true,
          body: ({ data, set, errors }) => (
            <DetailsForm
              fields={config.fields}
              values={data.details}
              errors={errors}
              change={(k, v) => set({ details: withDetail(data.details, k, v) } as Partial<D>)}
              sections={config.layouts.find((l) => l.kind === "form")?.config.items}
            />
          ),
          facts: (d) => detailFacts(config.fields, d.details),
        },
      ]
    : [];
