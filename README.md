# git-log-stream

Parse `git log` output into typed JavaScript objects using Node.js streams. Zero dependencies, ESM only.

Git must be available on `PATH`.

## Usage

```ts
import { commits } from "git-log-stream";

for await (const commit of commits({ maxCount: 5, noMerges: true })) {
  console.log(commit.commit.short, commit.subject);
  console.log("Author:", commit.author.name, commit.author.date);
}
```

Leaving the loop early (`break`, `return`, or a thrown error) stops the git process.

To run against another repository, pass `spawn` options as the second argument:

```ts
commits({ since: "2 weeks ago" }, { cwd: "/path/to/repo" });
```

## API

### `commits(config?, options?)`

An async generator that yields `Commit` objects. Use this when you want typed results.

### `parseLogStream(config?, options?)`

Returns a Node.js `Readable` in object mode. Use it when you need to pipe the commits into other streams. Items are plain objects shaped like `Commit`, but the stream itself is not typed.

Destroying the stream kills git. Failures are emitted as `error` events on the returned stream, so `for await` rethrows them.

### Arguments

`config` holds `git log` options in camelCase. Each key becomes a long flag:

| Config                | Git argument           |
| --------------------- | ---------------------- |
| `{ maxCount: 10 }`    | `--max-count=10`       |
| `{ noMerges: true }`  | `--no-merges`          |
| `{ author: "alice" }` | `--author=alice`       |
| `{ merges: false }`   | _(omitted)_            |

`false`, `null` and `undefined` are skipped. Numbers and strings are passed as `--name=value`.

`options` is passed to `child_process.spawn`, for example `cwd` or `env`. `stdio` and `shell` cannot be set.

### Unsupported options

Options that change the layout of the log would break parsing, so they throw a `TypeError`: `format`, `pretty`, `oneline`, `graph`, `patch`, `stat`, `shortstat`, `numstat`, `summary`, `nameOnly`, `nameStatus` and `raw`.

`parseLogStream` throws synchronously. `commits` is a generator, so the same error is thrown on the first iteration.

### Errors

If git exits with a non-zero code or is killed by a signal, the stream fails with `GitLogError`:

```ts
import { commits, GitLogError } from "git-log-stream";

try {
  for await (const commit of commits({}, { cwd: "/not/a/repo" })) {
    // ...
  }
} catch (error) {
  if (error instanceof GitLogError) {
    console.error(error.exitCode, error.signal, error.stderr);
  }
}
```

`stderr` is capped at 10 KiB. If git cannot be started at all (for example, it is not installed), the original `spawn` error is emitted instead.

## Output

Each commit has this shape:

```ts
interface Commit {
  commit: { long: string; short: string };
  tree: { long: string; short: string };
  author: { name: string; email: string; date: Date };
  committer: { name: string; email: string; date: Date };
  subject: string;
  body: string;
}
```

Dates are read from the strict ISO 8601 placeholders (`%aI`, `%cI`). `body` is the raw `%b` text, so it usually ends with a newline. Trim it if you need to. Control characters inside a message, including `\x1f`, are kept as they are.

The `Commit` type and the `fields` schema are exported. `fields` is read-only, and the set of fields is fixed.

## Limitations

- **No revisions or paths.** You cannot pass `HEAD~10..HEAD` or `-- src/`.
- **No repeated flags.** An option can appear once, so `--author` twice is not possible.
- **No short flags.** Only long options are generated from the config.
- **Fixed fields.** Custom `--format` placeholders are not supported.
- **Empty repositories.** `git log` fails on a repository without commits, so you get a `GitLogError`.

## License

MIT
