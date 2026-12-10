import { connectClient } from "../../../packages/cli/transport.js";
export { CliError, usage } from "../../../packages/cli/transport.js";
export const {
  serverOrigin,
  authenticationFor,
  authenticationStatus,
  configureAuthentication,
  requester,
  verifyConnection,
  withTerminalPrompt,
} = connectClient("Knowledge");
