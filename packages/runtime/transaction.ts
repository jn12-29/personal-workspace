import type { DatabaseSync } from "node:sqlite";
export function transaction<T>(
  db: DatabaseSync,
  run: () => T,
  rollback = false,
  readOnly = false,
): T {
  const nested = db.isTransaction;
  db.exec(
    nested
      ? "SAVEPOINT workspace_transaction"
      : readOnly
        ? "BEGIN"
        : "BEGIN IMMEDIATE",
  );
  try {
    const result = run();
    if (nested) {
      if (rollback) db.exec("ROLLBACK TO workspace_transaction");
      db.exec("RELEASE workspace_transaction");
    } else db.exec(rollback ? "ROLLBACK" : "COMMIT");
    return result;
  } catch (error) {
    db.exec(
      nested
        ? "ROLLBACK TO workspace_transaction; RELEASE workspace_transaction"
        : "ROLLBACK",
    );
    throw error;
  }
}

export function readSnapshot<T>(db: DatabaseSync, read: () => T) {
  return transaction(db, read, false, true);
}
