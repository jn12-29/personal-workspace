export const help = () => `knowledge — Personal Knowledge CLI

knowledge config [--server URL] | config show | config auth show|clear|set PRESET
knowledge doctor | describe | overview | tree | history
knowledge search TEXT [--scope pending] | context ID|TITLE|PATH [--scope pending]
knowledge capture TITLE [--file markdown] [--parent ID] [--pending]
knowledge note create TITLE | note title ID TITLE | note body ID --file markdown
knowledge note patch ID --file JSON | note trash|restore ID | note revision ID VERSION
knowledge branch add|remove ID PARENT | branch move ID FROM TO [--order NUMBER]
knowledge relation set ID --file JSON
knowledge attachment upload ID --file PATH [--type MIME] | attachment download ASSET --out PATH
knowledge agent init DIR | agent read AGENTS.md|MEMORY.md | agent write NAME --file PATH [--base-version UUID]
knowledge changes show | changes load --file JSON | changes edit ID --file JSON | changes revise --file BATCH_PATCH
knowledge changes accept|reject|reopen ID... | changes withdraw BATCH
knowledge preview|apply --file ENVELOPE | undo COMMAND_HISTORY_ID
knowledge publish preview|update --file JSON | publish status | publish withdraw RELEASE_ID
knowledge export ID --out FILE | import TITLE --file FILE

Authentication presets: cloudflare, bearer, basic, custom. Use KNOWLEDGE_SERVER or --server.
Unattended: KNOWLEDGE_AUTH_ORIGIN (HTTPS), KNOWLEDGE_AUTH_TYPE and KNOWLEDGE_CF_CLIENT_ID /
KNOWLEDGE_CF_CLIENT_SECRET, KNOWLEDGE_BEARER_TOKEN, KNOWLEDGE_BASIC_USERNAME /
KNOWLEDGE_BASIC_PASSWORD or KNOWLEDGE_AUTH_HEADERS (JSON).
Use --json for machine output. --file - reads stdin. --pending submits a change for review.
Use --context FILE with the epoch and revision you observed for a read/modify/write sequence.
PARENT or FROM can be root. Changes files contain {batch,actions}; edit takes one action.
A note is allocated a UUID on creation. A local patch takes {"find":"unique text","replace":"replacement"}.
An envelope contains {epoch,baseRevision,commandId,payload}. describe returns its operation schema.
Examples:
  knowledge capture "阅读笔记" --file reading.md
  knowledge search "图数据库" --scope pending --json
  knowledge changes accept UUID --context review.json
  knowledge publish preview --file article.json
Exit codes: 2 input, 3 access, 4 conflict, 5 connection/server.`;
