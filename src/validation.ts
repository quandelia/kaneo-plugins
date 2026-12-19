import { z } from "zod";
import { MAX_OVERVIEW } from "./overview/model.js";
import {
  type Cell,
  type Topic,
  MAX_GROUP,
  MAX_TOPICS,
  MAX_DETAILS,
  MAX_SUMMARY,
  MAX_TITLE,
  statuses,
} from "./portfolio/model.js";

/*
 * Input validation. PostgreSQL JSONB rejects NUL and unpaired Unicode surrogates.
 */
const text = (max: number) =>
  z
    .string()
    .max(max)
    .refine((s) => !s.includes("\0") && s.isWellFormed());

const title = (max: number) =>
  text(max)
    .trim()
    .min(1)
    .regex(/^[^\r\n]+$/);

export const topic = z.strictObject({
  id: z.uuid(),
  name: title(MAX_TITLE),
  group: title(MAX_GROUP).optional(),
  hidden: z.boolean(),
}) satisfies z.ZodType<Topic>;
const topicList = z.array(topic).max(MAX_TOPICS);

export const topicChanges = z.strictObject({
  previous: topicList,
  columns: topicList,
});

export const cellUpdate = z
  .strictObject({
    status: z.enum(statuses).optional(),
    summary: text(MAX_SUMMARY)
      .trim()
      .regex(/^[^\r\n]*$/)
      .optional(),
    details: text(MAX_DETAILS).optional(),
  })
  .refine(
    ({ status, summary, details }) =>
      status !== undefined || summary !== undefined || details !== undefined,
    "Provide a status, summary or details.",
  ) satisfies z.ZodType<Partial<Cell>>;

export const overviewUpdate = z.strictObject({
  markdown: text(MAX_OVERVIEW),
});
