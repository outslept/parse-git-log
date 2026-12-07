import { spawn, type SpawnOptions } from "node:child_process";
import { PassThrough, type Readable } from "node:stream";
import { GitLogError } from "./errors.js";

const MAX_STDERR_BYTES = 10 * 1024;

/** Options options that change the log layout and would break record parsing. */
const RESERVED_OPTIONS: ReadonlySet<string> = new Set([
  "format",
  "pretty",
  "oneline",
  "graph",
  "patch",
  "stat",
  "shortstat",
  "numstat",
  "summary",
  "name-only",
  "name-status",
  "raw",
]);

export type CliArgValue = string | number | boolean | null | undefined;

/** `spawn` options that this library does not control itself. */
export type GitSpawnOptions = Omit<SpawnOptions, "stdio" | "shell">;

function camelToKebab(value: string): string {
  return value.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
}

/**
 * Turns an options object into long CLI flags: `{ maxCount: 5, noMerges: true }`
 * becomes `["--max-count=5", "--no-merges"]`. `false`, `null` and `undefined` are skipped.
 */
export function formatArgs(options: Readonly<Record<string, CliArgValue>>): string[] {
  const args: string[] = [];
  for (const [key, value] of Object.entries(options)) {
    if (value === false || value === null || value === undefined) continue;
    const name = camelToKebab(key);
    if (RESERVED_OPTIONS.has(name)) {
      throw new TypeError(`Option "${key}" changes the log output format and is not supported`);
    }
    args.push(value === true ? `--${name}` : `--${name}=${value}`);
  }
  return args;
}

/**
 * Runs git and exposes its stdout. The stream fails with `GitLogError` on a
 * non-zero exit, and git is killed if the stream is destroyed early.
 */
export function spawnGit(args: readonly string[], options: GitSpawnOptions = {}): Readable {
  const child = spawn("git", [...args], options);

  const output = new PassThrough({
    destroy(error, callback) {
      // Without this, git blocks on a full pipe forever once nobody reads it.
      if (child.exitCode === null && child.signalCode === null) child.kill();
      callback(error);
    },
  });

  const stderrChunks: Buffer[] = [];
  let stderrBytes = 0;
  child.stderr.on("data", (chunk: Buffer) => {
    if (stderrBytes >= MAX_STDERR_BYTES) return;
    stderrChunks.push(chunk);
    stderrBytes += chunk.length;
  });

  child.stdout.pipe(output, { end: false });

  child.on("error", (error) => output.destroy(error));
  child.on("close", (code, signal) => {
    if (output.destroyed) return;
    if (code === 0) {
      output.end();
      return;
    }
    const stderr = Buffer.concat(stderrChunks)
      .subarray(0, MAX_STDERR_BYTES)
      .toString("utf8")
      .trim();
    const reason = signal === null ? `exit code ${code}` : `signal ${signal}`;
    output.destroy(
      new GitLogError(`git log failed (${reason})${stderr === "" ? "" : `: ${stderr}`}`, {
        exitCode: code,
        signal,
        stderr,
      }),
    );
  });

  return output;
}
