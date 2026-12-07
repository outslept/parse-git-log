import { pipeline, type Readable } from "node:stream";
import type { Commit } from "./fields.js";
import { formatArgs, spawnGit, type CliArgValue, type GitSpawnOptions } from "./git.js";
import { createParser, LOG_FORMAT } from "./parser.js";

export { GitLogError } from "./errors.js";
export { fields } from "./fields.js";
export type { Commit } from "./fields.js";

/** `git log` options as an object: `{ maxCount: 10, noMerges: true }`. */
export type LogConfig = Readonly<Record<string, CliArgValue>>;

/** Options passed to `child_process.spawn`, for example `cwd` or `env`. */
export type LogOptions = GitSpawnOptions;

/**
 * Streams the output of `git log` as commit objects. Destroying the stream
 * stops the git process. Failures arrive as `GitLogError` on the stream.
 */
export function parseLogStream(config: LogConfig = {}, options: LogOptions = {}): Readable {
  const args = ["log", "--no-show-signature", ...formatArgs(config), `--format=${LOG_FORMAT}`];
  const parser = createParser();
  // pipeline destroys every stream on failure or early close.
  // The consumer sees the error on `parser`.
  pipeline(spawnGit(args, options), parser, () => undefined);
  return parser;
}

/** Same as `parseLogStream`, but typed. Leaving the loop early stops git. */
export async function* commits(
  config: LogConfig = {},
  options: LogOptions = {},
): AsyncGenerator<Commit, void, undefined> {
  for await (const commit of parseLogStream(config, options)) {
    yield commit;
  }
}
