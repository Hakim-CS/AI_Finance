import { randomUUID } from 'crypto';
import multer from 'multer';
import path from 'path';

const UPLOADS_DIR = path.join(__dirname, '..', '..', 'uploads');
export const AVATARS_DIR = path.join(UPLOADS_DIR, 'avatars');
export const AUDIO_DIR = path.join(UPLOADS_DIR, 'audio');

/*
 * Accepted upload types, mapped to the extension the server gives the stored file.
 *
 * The client's filename is never used: its "extension" could carry shell
 * metacharacters (SEC-01), or make express.static serve active content such as
 * .html or .svg from the API's origin (SEC-05).
 */
export const AVATAR_TYPES: ReadonlyMap<string, string> = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['image/gif', '.gif'],
]);

export const AUDIO_TYPES: ReadonlyMap<string, string> = new Map([
  ['audio/webm', '.webm'],
  ['video/webm', '.webm'], // some browsers label audio-only WebM recordings as video
  ['audio/ogg', '.ogg'],
  ['audio/wav', '.wav'],
  ['audio/mpeg', '.mp3'],
  ['audio/mp4', '.m4a'],
  ['audio/x-m4a', '.m4a'],
]);

/** Extension for an accepted MIME type, ignoring parameters such as `;codecs=opus`; undefined if not accepted. */
export function extensionFor(mimetype: string, accepted: ReadonlyMap<string, string>): string | undefined {
  return accepted.get(mimetype.split(';')[0].trim().toLowerCase());
}

interface UploadOptions {
  dir: string;
  /** Stored files are named `<prefix><uuid><extension>`. */
  prefix: string;
  accepted: ReadonlyMap<string, string>;
  maxBytes: number;
  rejectMessage: string;
}

/** Multer middleware that accepts only `accepted` MIME types and names every stored file on the server. */
export function createUpload({ dir, prefix, accepted, maxBytes, rejectMessage }: UploadOptions): multer.Multer {
  return multer({
    storage: multer.diskStorage({
      destination: dir, // multer creates the folder when it is missing
      filename: (_req, file, cb) => {
        const extension = extensionFor(file.mimetype, accepted);
        if (extension) cb(null, `${prefix}${randomUUID()}${extension}`);
        else cb(new Error(rejectMessage), '');
      },
    }),
    limits: { fileSize: maxBytes },
    fileFilter: (_req, file, cb) => {
      if (extensionFor(file.mimetype, accepted)) cb(null, true);
      else cb(new Error(rejectMessage));
    },
  });
}

export const uploadAvatar = createUpload({
  dir: AVATARS_DIR,
  prefix: '',
  accepted: AVATAR_TYPES,
  maxBytes: 2 * 1024 * 1024, // 2 MB
  rejectMessage: 'Only JPEG, PNG, WebP or GIF images are allowed',
});

export const uploadAudio = createUpload({
  dir: AUDIO_DIR,
  prefix: 'voice_',
  accepted: AUDIO_TYPES,
  maxBytes: 10 * 1024 * 1024, // 10 MB
  rejectMessage: 'Only audio files are allowed',
});
