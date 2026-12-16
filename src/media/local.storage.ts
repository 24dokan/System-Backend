import { createHmac, timingSafeEqual } from 'crypto';
import { mkdir, open, rm, stat } from 'fs/promises';
import { dirname, resolve, sep } from 'path';
import { Readable, Transform } from 'stream';
import { pipeline } from 'stream/promises';
import { ConfigService } from '@nestjs/config';
import { basePath } from '../common/cookies';
import { StorageService, UploadTarget } from './storage.service';

/**
 * The key that signs file links.
 *
 * Set MEDIA_SIGNING_SECRET to give file links a secret of their own. When it is not set, one is
 * worked out from JWT_ACCESS_SECRET instead, so an existing install keeps working. Either way the
 * key is different from the one that signs login tokens, so rotating login secrets does not break
 * every picture on the site, and a leak of one does not hand over the other.
 */
function signingSecret(config: ConfigService): string {
  const own = config.get<string>('MEDIA_SIGNING_SECRET');
  if (own) return own;
  return createHmac('sha256', config.getOrThrow('JWT_ACCESS_SECRET')).update('24dokan/media-url-signing/v1').digest('hex');
}

/**
 * Local driver (default): files are kept in a folder on this machine (STORAGE_LOCAL_DIR, default ./storage).
 * It mimics cloud storage: links are signed and expire, so the rest of the app behaves the same way.
 */
export class LocalStorage extends StorageService {
  readonly root: string;
  private secret: string;
  private base: string;

  constructor(config: ConfigService) {
    super();
    this.root = resolve(config.get('STORAGE_LOCAL_DIR') || './storage');
    this.secret = signingSecret(config);
    // '' = same host (relative links). Under a base path (BASE_PATH=/exporters) the links start with it.
    this.base = (config.get<string>('STORAGE_PUBLIC_URL') || basePath(config.get<string>('BASE_PATH'))).replace(/\/$/, '');
  }

  /** Absolute path for a key. Throws if the key tries to leave the storage folder. */
  pathFor(key: string): string {
    const p = resolve(this.root, key);
    if (!p.startsWith(this.root + sep)) throw new Error('Invalid storage key');
    return p;
  }

  sign(action: 'put' | 'get', key: string, exp: number, size = 0): string {
    return createHmac('sha256', this.secret).update(`${action}:${key}:${exp}:${size}`).digest('hex');
  }

  verify(action: 'put' | 'get', key: string, exp: number, size: number, sig: string): boolean {
    if (!key || !Number.isFinite(exp) || exp < Date.now() / 1000 || !sig) return false;
    const want = Buffer.from(this.sign(action, key, exp, size));
    const got = Buffer.from(sig);
    return want.length === got.length && timingSafeEqual(want, got);
  }

  async presignUpload(key: string, contentType: string, contentLength: number, ttlSeconds = 600): Promise<UploadTarget> {
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const q = new URLSearchParams({ key, exp: String(exp), size: String(contentLength), sig: this.sign('put', key, exp, contentLength) });
    return { url: `${this.base}/api/media/local/upload?${q}`, method: 'PUT', headers: { 'Content-Type': contentType } };
  }

  async presignDownload(key: string, ttlSeconds = 3600): Promise<string> {
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const q = new URLSearchParams({ key, exp: String(exp), sig: this.sign('get', key, exp) });
    return `${this.base}/api/media/local/file?${q}`;
  }

  async objectSize(key: string): Promise<number | null> {
    try {
      return (await stat(this.pathFor(key))).size;
    } catch {
      return null;
    }
  }

  /** Streams the upload to disk. Returns false (and removes the partial file) if it is not exactly `expected` bytes. */
  async write(key: string, body: Readable, expected: number): Promise<boolean> {
    const path = this.pathFor(key);
    await mkdir(dirname(path), { recursive: true });
    let file;
    try {
      file = await open(path, 'wx'); // 'wx': never overwrite an existing original
    } catch {
      return false;
    }
    let written = 0;
    const limiter = new Transform({
      transform(chunk: Buffer, _enc, cb) {
        written += chunk.length;
        written > expected ? cb(new Error('Too many bytes')) : cb(null, chunk);
      },
    });
    try {
      await pipeline(body, limiter, file.createWriteStream());
    } catch {
      await rm(path, { force: true });
      return false;
    }
    if (written !== expected) { await rm(path, { force: true }); return false; }
    return true;
  }

  /** Reads only the first bytes, so checking what a file really is costs almost nothing. */
  async readHead(key: string, bytes: number): Promise<Buffer | null> {
    let file;
    try {
      file = await open(this.pathFor(key), 'r');
      const buffer = Buffer.alloc(bytes);
      const { bytesRead } = await file.read(buffer, 0, bytes, 0);
      return buffer.subarray(0, bytesRead);
    } catch {
      return null;
    } finally {
      await file?.close().catch(() => undefined);
    }
  }

  async remove(key: string): Promise<void> {
    await rm(this.pathFor(key), { force: true });
  }
}
