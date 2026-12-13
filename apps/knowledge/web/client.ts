import { uuid } from "../../../packages/ui/uuid.ts";
import type { Action, Note, Suggestion } from "../shared/model.ts";
import type { workspace, context } from "../server/queries.ts";
export type Workspace = ReturnType<typeof workspace> & { publicOrigin: string };
export type Row = Workspace["notes"][number];
export type Detail = Omit<ReturnType<typeof context>, "assets"> & {
  assets: { id: string; name: string; type: string; size: number }[];
};
export interface Revision {
  epoch: string;
  revision: number;
}
export interface Result {
  revision: number;
  undoId?: string;
  notes: Note[];
  result?: unknown;
}
export type Run = (
  payload: unknown,
  preview?: boolean,
  base?: Revision,
) => Promise<Result>;
export type Apply = (actions: Action[], base?: Revision) => Promise<Result>;
export type Review = {
  names: Record<string, string>;
  assets: Record<string, string>;
  items: Suggestion[];
  conflicts: Record<string, string>;
} & Revision;
export async function request<T>(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch(
    (import.meta.env.VITE_WORKSPACE ? "/knowledge" : "") + "/api/agent" + path,
    {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    },
  );
  if (!res.ok) {
    const error = await res.json().catch(() => ({}));
    throw Error(error.message ?? "HTTP " + res.status);
  }
  return res.headers.get("Content-Type")?.includes("text/markdown")
    ? ((await res.text()) as T)
    : res.json();
}
export async function upload(file: File) {
  const id = uuid();
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  await request("/upload", { id, name: file.name, type: file.type, base64 });
  return id;
}
