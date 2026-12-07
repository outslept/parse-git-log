interface GitLogErrorInit {
  readonly exitCode: number | null;
  readonly signal: NodeJS.Signals | null;
  readonly stderr: string;
}

export class GitLogError extends Error {
  readonly exitCode: number | null;
  readonly signal: NodeJS.Signals | null;
  readonly stderr: string;

  constructor(message: string, init: GitLogErrorInit) {
    super(message);
    this.name = "GitLogError";
    this.exitCode = init.exitCode;
    this.signal = init.signal;
    this.stderr = init.stderr;
  }
}
