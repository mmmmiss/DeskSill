import fs from 'node:fs';
import path from 'node:path';

const TRANSIENT_LOCK_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
const MAX_RENAME_ATTEMPTS = 5;

function sleepSync(ms: number): void {
  if (ms <= 0) return;
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      // fallback busy wait if SharedArrayBuffer is unavailable
    }
  }
}

function writeRawSync(targetPath: string, data: string | Uint8Array | Buffer): void {
  if (typeof data === 'string') {
    fs.writeFileSync(targetPath, data, 'utf-8');
  } else {
    fs.writeFileSync(targetPath, data);
  }
}

/**
 * Atomically writes a file via a unique same-directory temp file + rename,
 * with Windows transient lock retries (EPERM/EBUSY/EACCES) and direct-write fallback.
 */
export function writeFileAtomicSync(
  filePath: string,
  data: string | Uint8Array | Buffer
): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const unique = `${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
  const tmpPath = `${filePath}.${unique}.tmp`;

  try {
    writeRawSync(tmpPath, data);

    let lastLockErr: unknown = null;
    for (let attempt = 1; attempt <= MAX_RENAME_ATTEMPTS; attempt++) {
      try {
        fs.renameSync(tmpPath, filePath);
        return;
      } catch (err) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code && TRANSIENT_LOCK_CODES.has(code)) {
          lastLockErr = err;
          if (attempt < MAX_RENAME_ATTEMPTS) {
            sleepSync(15 * attempt);
          }
          continue;
        }
        throw err;
      }
    }

    // Fallback: direct overwrite when antivirus/indexer keeps rename blocked on Windows
    if (lastLockErr) {
      writeRawSync(filePath, data);
    }
  } finally {
    try {
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    } catch {
      // ignore temp file cleanup failure
    }
  }
}
