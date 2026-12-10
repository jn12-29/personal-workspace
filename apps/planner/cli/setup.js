import * as connection from "./connection.js";
import { setupClient } from "../../../packages/cli/setup.js";
export const guidedConnection = setupClient(
  connection,
  "http://127.0.0.1:5173",
);
