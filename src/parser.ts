import { Transform, type TransformCallback } from "node:stream";
import { StringDecoder } from "node:string_decoder";
import { buildRecord, fields, formatKeys } from "./fields.js";

/** Field separator in the output. Git prints it for the `%x1f` placeholder. */
const FIELD_SEPARATOR = "\x1f";

/** `%x1e` ends a record, and git adds a newline after every record. */
const RECORD_TERMINATOR = "\x1e\n";

const KEYS = formatKeys(fields);

/** The `--format` value that matches `fields`. */
export const LOG_FORMAT = `${KEYS.map((key) => `%${key}`).join("%x1f")}%x1e`;

/** Splits a record into `count` values. The last value keeps any remaining separators. */
function splitFields(raw: string, count: number): string[] {
  const values: string[] = [];
  let start = 0;
  while (values.length < count - 1) {
    const end = raw.indexOf(FIELD_SEPARATOR, start);
    if (end === -1) break;
    values.push(raw.slice(start, end));
    start = end + 1;
  }
  values.push(raw.slice(start));
  return values;
}

function parseRecord(raw: string): Record<string, unknown> {
  return buildRecord(fields, splitFields(raw, KEYS.length));
}

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

/** Turns raw `git log` bytes into commit objects. */
export function createParser(): Transform {
  const decoder = new StringDecoder("utf8");
  let buffer = "";
  // Everything before this index was already searched for a terminator.
  let searchFrom = 0;

  return new Transform({
    readableObjectMode: true,
    transform(chunk: Buffer, _encoding: BufferEncoding, callback: TransformCallback) {
      try {
        buffer += decoder.write(chunk);
        let start = 0;
        for (
          let end = buffer.indexOf(RECORD_TERMINATOR, Math.max(start, searchFrom));
          end !== -1;
          end = buffer.indexOf(RECORD_TERMINATOR, start)
        ) {
          this.push(parseRecord(buffer.slice(start, end)));
          start = end + RECORD_TERMINATOR.length;
        }
        buffer = buffer.slice(start);
        searchFrom = Math.max(0, buffer.length - (RECORD_TERMINATOR.length - 1));
        callback();
      } catch (error) {
        callback(toError(error));
      }
    },
    flush(callback: TransformCallback) {
      try {
        buffer += decoder.end();
        if (buffer.trim() !== "") this.push(parseRecord(buffer));
        callback();
      } catch (error) {
        callback(toError(error));
      }
    },
  });
}
