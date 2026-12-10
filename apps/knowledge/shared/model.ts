import { z } from "zod";

export const id = z.uuid();
const parent = id.nullable();
const title = z.string().trim().min(1).max(500);
const body = z.string().max(4_000_000);
export const attribute = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("label"),
    name: title,
    value: z.string().max(4000),
  }),
  z.strictObject({ type: z.literal("relation"), name: title, target: id }),
]);
const target = { id };
export const action = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("create"),
    ...target,
    title,
    body: body.default(""),
    parent: parent.default(null),
    inbox: z.boolean().default(false),
  }),
  z.strictObject({ kind: z.literal("title"), ...target, value: title }),
  z.strictObject({ kind: z.literal("body"), ...target, value: body }),
  z.strictObject({
    kind: z.literal("patch"),
    ...target,
    find: body.min(1),
    replace: body,
  }),
  z.strictObject({ kind: z.literal("inbox"), ...target, value: z.boolean() }),
  z.strictObject({
    kind: z.literal("attributes"),
    ...target,
    value: z.array(attribute),
  }),
  z.strictObject({
    kind: z.literal("branch.add"),
    ...target,
    parent,
    order: z.number().optional(),
  }),
  z.strictObject({
    kind: z.literal("branch.move"),
    ...target,
    from: parent,
    parent,
    order: z.number().optional(),
  }),
  z.strictObject({ kind: z.literal("branch.remove"), ...target, parent }),
  z.strictObject({ kind: z.literal("attachment.add"), ...target, asset: id }),
  z.strictObject({
    kind: z.literal("attachment.remove"),
    ...target,
    asset: id,
  }),
  z.strictObject({ kind: z.literal("trash"), ...target }),
  z.strictObject({ kind: z.literal("restore"), ...target }),
  z.strictObject({
    kind: z.literal("revision"),
    ...target,
    version: z.int().positive(),
  }),
]);
export type Action = z.infer<typeof action>;
export interface Note {
  id: string;
  title: string;
  body: string;
  inbox: boolean;
  deleted: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  branches: { parent: string | null; order: number }[];
  attributes: z.infer<typeof attribute>[];
  attachments: string[];
}
export type Notes = Map<string, Note>;
export interface Suggestion {
  id: string;
  batch: string;
  action: Action;
  before: Note | null;
  after: Note | null;
  deps: string[];
  status: "pending" | "accepted" | "rejected";
}
export class Problem extends Error {
  status: number;
  code: string;
  details: unknown;
  constructor(
    status: number,
    code: string,
    message: string,
    details?: unknown,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
export function conflict(message: string, details?: unknown): never {
  throw new Problem(409, "CONFLICT", message, details);
}
export function missing(message: string): never {
  throw new Problem(404, "NOT_FOUND", message);
}
export const batchActions = z.array(action).min(1).max(1000);
export const selection = z.array(id).min(1);
export const envelope = z.strictObject({
  commandId: id,
  epoch: id,
  baseRevision: z.int().nonnegative(),
  payload: z.unknown(),
});
