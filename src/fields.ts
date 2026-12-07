/** Converts the raw text of one placeholder into its final value. */
export type FieldParser = (raw: string) => unknown;

/** A leaf with a custom parser: `[placeholder, parse]`. */
export type FieldTuple = readonly [key: string, parse: FieldParser];

/** A nested group of fields. */
export interface FieldTree {
  readonly [name: string]: FieldNode;
}

/**
 * A node is a `git log` placeholder (`"s"` for `%s`), a placeholder with a
 * parser (`["aI", parseDate]`), or a nested group.
 */
export type FieldNode = string | FieldTuple | FieldTree;

/** Maps a field schema to the type of the parsed object. */
export type Resolve<N> = N extends string
  ? string
  : N extends readonly [string, (raw: string) => infer R]
    ? R
    : { -readonly [K in keyof N]: Resolve<N[K]> };

const parseDate = (raw: string): Date => new Date(raw);

/**
 * The fields extracted from every commit. The order of this object is the order
 * of the placeholders in the `git log` format string.
 */
export const fields = {
  commit: { long: "H", short: "h" },
  tree: { long: "T", short: "t" },
  author: { name: "an", email: "ae", date: ["aI", parseDate] },
  committer: { name: "cn", email: "ce", date: ["cI", parseDate] },
  subject: "s",
  body: "b",
} as const satisfies FieldTree;

/** The parsed commit object. */
export type Commit = Resolve<typeof fields>;

function isTuple(node: FieldNode): node is FieldTuple {
  return Array.isArray(node);
}

/** Lists the placeholders in traversal order. */
export function formatKeys(tree: FieldTree): string[] {
  return Object.values(tree).flatMap((node) =>
    typeof node === "string" ? [node] : isTuple(node) ? [node[0]] : formatKeys(node),
  );
}

/**
 * Builds the nested object from raw values listed in the same order as
 * `formatKeys`. Missing values become empty strings.
 */
export function buildRecord(tree: FieldTree, values: readonly string[]): Record<string, unknown> {
  let cursor = 0;

  const walk = (node: FieldTree): Record<string, unknown> => {
    const result: Record<string, unknown> = {};
    for (const [name, child] of Object.entries(node)) {
      if (typeof child === "string" || isTuple(child)) {
        const value = values[cursor] ?? "";
        cursor += 1;
        result[name] = typeof child === "string" ? value : child[1](value);
      } else {
        result[name] = walk(child);
      }
    }
    return result;
  };

  return walk(tree);
}
