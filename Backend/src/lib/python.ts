import { execFile, type ExecFileException } from 'child_process';
import path from 'path';

/** Folder with the Python scripts and model files (<repo>/AI). */
export const AI_DIR = path.resolve(__dirname, '..', '..', '..', 'AI');

const DEFAULT_TIMEOUT_MS = 60_000;
const MAX_OUTPUT_BYTES = 1024 * 1024;
const MAX_KEPT_CHARS = 2_000;

export interface PythonRunOptions {
  /** Interpreter to run. Defaults to $PYTHON_BIN, then `python3`. */
  interpreter?: string;
  /** Folder that holds the script; also the working directory. Defaults to AI_DIR. */
  cwd?: string;
  /** Stop the script after this many milliseconds. Defaults to 60 s. */
  timeoutMs?: number;
}

/**
 * The script could not start, exited non-zero, or was stopped.
 * The message and the captured output are for server logs only: never send them to clients.
 */
export class PythonScriptError extends Error {
  readonly stdout: string;
  readonly stderr: string;

  constructor(message: string, stdout: string, stderr: string) {
    super(message);
    this.name = 'PythonScriptError';
    this.stdout = stdout.trim().slice(-MAX_KEPT_CHARS);
    this.stderr = stderr.trim().slice(-MAX_KEPT_CHARS);
  }
}

/**
 * Runs `script` from the AI folder and resolves with its stdout.
 *
 * `args` reach the interpreter as an argv array through execFile. No shell is
 * involved, so quotes, `$(...)`, backticks and `;` inside an argument are
 * passed through as plain text (SEC-01).
 */
export function runPythonScript(
  script: string,
  args: readonly string[],
  options: PythonRunOptions = {},
): Promise<string> {
  const interpreter = options.interpreter ?? (process.env.PYTHON_BIN || 'python3');
  const cwd = options.cwd ?? AI_DIR;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return new Promise((resolve, reject) => {
    execFile(
      interpreter,
      [path.resolve(cwd, script), ...args],
      { cwd, timeout: timeoutMs, maxBuffer: MAX_OUTPUT_BYTES, windowsHide: true },
      (error, stdout, stderr) => {
        if (error) {
          reject(new PythonScriptError(describeFailure(error, { interpreter, cwd, script, timeoutMs }, stdout, stderr), stdout, stderr));
        } else {
          resolve(stdout);
        }
      },
    );
  });
}

function describeFailure(
  error: ExecFileException,
  run: { interpreter: string; cwd: string; script: string; timeoutMs: number },
  stdout: string,
  stderr: string,
): string {
  if (error.code === 'ENOENT') {
    return `Could not start "${run.interpreter}" in ${run.cwd} (ENOENT): check that Python is installed and PYTHON_BIN is set correctly`;
  }
  const summary = error.signal
    ? `${run.script} was stopped by ${error.signal}${error.killed ? ` (timeout ${run.timeoutMs} ms or output limit reached)` : ''}`
    : `${run.script} exited with code ${String(error.code)}`;
  // Our scripts print failures as a JSON {"error": ...} line on stdout; uncaught exceptions end up on stderr.
  const detail = lastLine(stdout) || lastLine(stderr);
  return detail ? `${summary}: ${detail}` : summary;
}

function lastLine(text: string): string {
  const lines = text.trim().split('\n');
  return (lines[lines.length - 1] ?? '').trim().slice(0, 300);
}
