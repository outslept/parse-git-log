import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "vite-plus/test";
import { commits, GitLogError, parseLogStream } from "../src/index.js";

const DATE = "2026-01-02T03:04:05Z";

function gitEnv(dir: string): NodeJS.ProcessEnv {
  return {
    ...process.env,
    GIT_CEILING_DIRECTORIES: dirname(dir),
    GIT_AUTHOR_NAME: "Ann",
    GIT_AUTHOR_EMAIL: "ann@example.com",
    GIT_AUTHOR_DATE: DATE,
    GIT_COMMITTER_NAME: "Bob",
    GIT_COMMITTER_EMAIL: "bob@example.com",
    GIT_COMMITTER_DATE: DATE,
  };
}

async function collect<T>(source: AsyncIterable<T>): Promise<T[]> {
  const items: T[] = [];
  for await (const item of source) items.push(item);
  return items;
}

async function withTempDir(run: (dir: string) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), "git-log-"));
  try {
    await run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("reads commits from a real repository", async () => {
  await withTempDir(async (dir) => {
    const env = gitEnv(dir);
    const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, env, stdio: "pipe" });
    git("init", "-q");
    git(
      "-c",
      "commit.gpgsign=false",
      "commit",
      "-q",
      "--allow-empty",
      "-m",
      "subject",
      "-m",
      "line1\x1fline2",
    );

    const [commit, ...rest] = await collect(commits({}, { cwd: dir, env }));

    expect(rest).toHaveLength(0);
    expect(commit?.subject).toBe("subject");
    expect(commit?.body.trim()).toBe("line1\x1fline2");
    expect(commit?.author.name).toBe("Ann");
    expect(commit?.committer.email).toBe("bob@example.com");
    expect(commit?.author.date.getTime()).toBe(Date.parse(DATE));
  });
});

test("fails with GitLogError outside a repository", async () => {
  await withTempDir(async (dir) => {
    const run = collect(commits({}, { cwd: dir, env: gitEnv(dir) }));
    await expect(run).rejects.toBeInstanceOf(GitLogError);
    await expect(run).rejects.toMatchObject({ exitCode: 128 });
  });
});

test("rejects options that change the output format", () => {
  expect(() => parseLogStream({ format: "%H" })).toThrow(TypeError);
  expect(() => parseLogStream({ nameOnly: true })).toThrow(TypeError);
});
