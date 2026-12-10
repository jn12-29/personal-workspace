import type { DatabaseSync } from "node:sqlite";
import type { Response } from "express";
import { missing } from "../shared/model.ts";
export function serveAsset(
  db: DatabaseSync,
  table: "blobs" | "assets",
  id: string,
  res: Response,
) {
  const row = db
    .prepare("SELECT name,type,bytes FROM " + table + " WHERE id=?")
    .get(id);
  if (!row) missing("附件不存在");
  if (
    row.type === "application/pdf" &&
    res.req.get("Sec-Fetch-Dest") === "document" &&
    res.req.query.download !== "1"
  ) {
    res.redirect("/pdf/" + id);
    return;
  }
  const type = String(row.type),
    inline = [
      "image/png",
      "image/jpeg",
      "image/gif",
      "image/webp",
      "application/pdf",
    ].includes(type);
  res
    .attachment(String(row.name))
    .set("Content-Type", inline ? type : "application/octet-stream");
  if (inline && res.req.query.download !== "1")
    res.set(
      "Content-Disposition",
      String(res.get("Content-Disposition")).replace(/^attachment/, "inline"),
    );
  res
    .set({
      "Content-Security-Policy": "sandbox; default-src 'none'",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    })
    .send(Buffer.from(row.bytes as Uint8Array));
}
