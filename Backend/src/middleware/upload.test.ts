import express, { type ErrorRequestHandler } from 'express';
import { mkdtemp, readdir, rm } from 'fs/promises';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AUDIO_TYPES, AVATAR_TYPES, createUpload, extensionFor } from './upload';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'aura-upload-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const voiceUpload = () =>
  createUpload({ dir, prefix: 'voice_', accepted: AUDIO_TYPES, maxBytes: 1024 * 1024, rejectMessage: 'Only audio files are allowed' });
const avatarUpload = () =>
  createUpload({ dir, prefix: '', accepted: AVATAR_TYPES, maxBytes: 1024 * 1024, rejectMessage: 'Only images are allowed' });

/** Posts one multipart file through `upload` on a real HTTP server and reports what was stored. */
async function send(upload: ReturnType<typeof createUpload>, file: { name: string; type: string }) {
  const app = express();
  app.post('/upload', upload.single('file'), (req, res) => {
    res.json({ filename: req.file?.filename });
  });
  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  };
  app.use(onError);

  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  try {
    const { port } = server.address() as AddressInfo;
    const form = new FormData();
    form.append('file', new Blob(['not really audio'], { type: file.type }), file.name);
    const res = await fetch(`http://127.0.0.1:${port}/upload`, { method: 'POST', body: form });
    const body = (await res.json()) as { filename?: string; error?: string };
    return { status: res.status, body, stored: await readdir(dir) };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe('voice uploads', () => {
  it('names the stored file on the server and ignores the client filename (SEC-01)', async () => {
    const { status, body, stored } = await send(voiceUpload(), { name: 'clip.$(touch pwned)', type: 'audio/webm' });

    expect(status).toBe(200);
    expect(body.filename).toMatch(new RegExp(`^voice_${UUID}\\.webm$`));
    expect(stored).toEqual([body.filename]);
  });

  it('takes the extension from the MIME type, not from the client filename', async () => {
    const { body } = await send(voiceUpload(), { name: 'recording.mp3', type: 'audio/ogg;codecs=opus' });

    expect(body.filename).toMatch(new RegExp(`^voice_${UUID}\\.ogg$`));
  });

  it('rejects files that are not audio and stores nothing', async () => {
    const { status, body, stored } = await send(voiceUpload(), { name: 'run.sh', type: 'text/x-shellscript' });

    expect(status).toBe(400);
    expect(body.error).toBe('Only audio files are allowed');
    expect(stored).toEqual([]);
  });
});

describe('avatar uploads', () => {
  it('never keeps an active-content extension from the client (SEC-05)', async () => {
    const { body } = await send(avatarUpload(), { name: 'avatar.html', type: 'image/jpeg' });

    expect(body.filename).toMatch(new RegExp(`^${UUID}\\.jpg$`));
  });

  it('rejects SVG, which can carry scripts', async () => {
    const { status, stored } = await send(avatarUpload(), { name: 'avatar.svg', type: 'image/svg+xml' });

    expect(status).toBe(400);
    expect(stored).toEqual([]);
  });
});

describe('extensionFor', () => {
  it('normalizes case and drops MIME parameters', () => {
    expect(extensionFor('Audio/WebM; codecs=opus', AUDIO_TYPES)).toBe('.webm');
  });

  it('does not treat object keys such as "constructor" as accepted types', () => {
    expect(extensionFor('constructor', AUDIO_TYPES)).toBeUndefined();
    expect(extensionFor('__proto__', AVATAR_TYPES)).toBeUndefined();
  });
});
