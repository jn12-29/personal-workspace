import { execFile } from "node:child_process";
import { constants, existsSync } from "node:fs";
import { access, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const daemon = "/Library/LaunchDaemons/com.personal-workspace.app.plist";

// Only the installed daemon's database can trigger macOS authorization.
async function privateCopy(source: string) {
  console.log("请在 macOS 中授权只读复制正式库。");
  const { stdout } = await run("/usr/bin/osascript", [
    "-e",
    String.raw`on run argv
      set sourceFile to quoted form of (item 1 of argv)
      set shellCommand to "set -eu
        umask 077
        dir=$(/usr/bin/mktemp -d /private/tmp/workspace-dev.XXXXXXXX)
        trap '/bin/rm -r \"$dir\"' EXIT
        /usr/bin/sqlite3 -init /dev/null -readonly " & sourceFile & " '.timeout 5000' \".backup $dir/workspace.sqlite\"
        /usr/sbin/chown ${process.getuid!()} \"$dir/workspace.sqlite\" \"$dir\"
        trap - EXIT
        echo \"$dir\""
      return do shell script shellCommand with administrator privileges
    end run`,
    source,
  ]);
  const directory = stdout.trim();
  return {
    path: join(directory, "workspace.sqlite"),
    cleanup: () => rm(directory, { recursive: true }),
  };
}

export async function devSource(
  requested: string | undefined,
  configuredHome: string | undefined,
  defaultHome: string,
): Promise<{ path: string; cleanup?: () => Promise<void> }> {
  if (requested)
    return { path: resolve(process.env.INIT_CWD ?? process.cwd(), requested) };
  const installed =
    !configuredHome && process.platform === "darwin" && existsSync(daemon);
  const home = installed
    ? (
        await run("/usr/bin/plutil", [
          "-extract",
          "EnvironmentVariables.WORKSPACE_HOME",
          "raw",
          daemon,
        ])
      ).stdout.trim()
    : (configuredHome ?? defaultHome);
  const path = resolve(home, "Data", "workspace.sqlite");
  try {
    await access(path, constants.R_OK);
  } catch (error) {
    if (installed && (error as NodeJS.ErrnoException).code === "EACCES")
      return privateCopy(path);
    throw new Error(
      `无法读取正式库 ${path}，请用 --copy-from 指定可读的统一私库或快照。`,
      { cause: error },
    );
  }
  return { path };
}
