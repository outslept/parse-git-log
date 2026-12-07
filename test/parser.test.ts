import { expect, test } from "vite-plus/test";
import { createParser } from "../src/parser.js";

const DATE = "2026-01-02T03:04:05+02:00";

const record = (values: readonly string[]): string => `${values.join("\x1f")}\x1e\n`;

const first = ["H1", "h1", "T1", "t1", "Ann", "a@x", DATE, "Bob", "b@x", DATE, "Привет", "body"];
const second = [...first.slice(0, 10), "plain", "a\x1fb\x1fc"];

async function collect(source: AsyncIterable<unknown>): Promise<unknown[]> {
  const items: unknown[] = [];
  for await (const item of source) items.push(item);
  return items;
}

async function run(chunks: readonly Buffer[]): Promise<unknown[]> {
  const parser = createParser();
  const result = collect(parser);
  for (const chunk of chunks) parser.write(chunk);
  parser.end();
  return result;
}

const input = Buffer.from(record(first) + record(second), "utf8");

test("parses records into nested objects with dates", async () => {
  const [one, two] = await run([input]);
  expect(one).toEqual({
    commit: { long: "H1", short: "h1" },
    tree: { long: "T1", short: "t1" },
    author: { name: "Ann", email: "a@x", date: new Date(DATE) },
    committer: { name: "Bob", email: "b@x", date: new Date(DATE) },
    subject: "Привет",
    body: "body",
  });
  expect(two).toMatchObject({ subject: "plain" });
});

test("keeps separators inside the last field", async () => {
  const [, two] = await run([input]);
  expect(two).toMatchObject({ body: "a\x1fb\x1fc" });
});

test("gives the same result for every split of the input", async () => {
  const expected = await run([input]);
  expect(expected).toHaveLength(2);
  for (let index = 1; index < input.length; index++) {
    expect(await run([input.subarray(0, index), input.subarray(index)])).toEqual(expected);
  }
});

test("emits nothing for empty input", async () => {
  expect(await run([])).toEqual([]);
});
