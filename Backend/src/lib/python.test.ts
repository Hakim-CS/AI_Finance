import { existsSync } from 'fs';
import { mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PythonScriptError, runPythonScript } from './python';

// Node stands in for the Python interpreter, so these tests need no Python install.
const node = process.execPath;
let dir: string;

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'aura-python-'));
  await writeFile(path.join(dir, 'echo-args.js'), 'process.stdout.write(JSON.stringify(process.argv.slice(2)));');
  await writeFile(
    path.join(dir, 'fail.js'),
    'process.stdout.write(JSON.stringify({ error: "model file missing" }));' +
      'process.stderr.write("UserWarning: FP16 is not supported on CPU\\n");' +
      'process.exit(3);',
  );
  await writeFile(path.join(dir, 'hang.js'), 'setTimeout(() => {}, 60_000);');
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('runPythonScript', () => {
  it('passes every argument through literally, with no shell in between (SEC-01)', async () => {
    const marker = path.join(dir, 'pwned');
    const args = [
      `$(touch ${marker})`,
      `\`touch ${marker}\``,
      `x; touch ${marker}`,
      `" && touch "${marker}`,
      'two words',
      '',
    ];

    const stdout = await runPythonScript('echo-args.js', args, { interpreter: node, cwd: dir });

    expect(JSON.parse(stdout)).toEqual(args);
    expect(existsSync(marker)).toBe(false);
  });

  it("rejects with the exit code and the script's own error message", async () => {
    const error = await runPythonScript('fail.js', [], { interpreter: node, cwd: dir }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(PythonScriptError);
    expect((error as PythonScriptError).message).toBe('fail.js exited with code 3: {"error":"model file missing"}');
    expect((error as PythonScriptError).stderr).toContain('FP16');
  });

  it('stops a script that runs past its timeout', async () => {
    await expect(runPythonScript('hang.js', [], { interpreter: node, cwd: dir, timeoutMs: 200 })).rejects.toThrow(
      'hang.js was stopped by SIGTERM (timeout 200 ms or output limit reached)',
    );
  });

  it('says how to fix a missing interpreter', async () => {
    await expect(
      runPythonScript('echo-args.js', [], { interpreter: 'no-such-python-binary', cwd: dir }),
    ).rejects.toThrow(/Could not start "no-such-python-binary".*PYTHON_BIN/);
  });
});
