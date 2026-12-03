import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { HOTFOLDER_DIR, getSessionDir } from '../config/paths.js';
import { getDatabase } from '../config/database.js';
import { broadcastEvent } from './websocketService.js';

interface FileCandidate {
  path: string;
  filename: string;
  size: number;
  lastChecked: number;
}

export const PREVIEW_PENDING_FILENAME = '__preview_pending__.jpg';
const SUPPORTED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

export interface HotfolderFileEntry {
  filePath: string;
  filename: string;
  size: number;
  mtimeMs: number;
}

/**
 * Recursively list supported image files inside a directory (handles EOS Utility date subfolders like 2026_12_03),
 * ordered chronologically so multi-shot bursts ingest in capture order.
 */
export function collectHotfolderFiles(rootDir: string): HotfolderFileEntry[] {
  const results: HotfolderFileEntry[] = [];
  if (!fs.existsSync(rootDir)) return results;

  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
        continue;
      }
      if (!entry.isFile() || entry.name.endsWith('.tmp') || entry.name.endsWith('.part')) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!SUPPORTED_EXTENSIONS.has(ext)) continue;
      try {
        const stats = fs.statSync(fullPath);
        if (stats.isFile() && stats.size > 0) {
          results.push({
            filePath: fullPath,
            filename: entry.name,
            size: stats.size,
            mtimeMs: stats.mtimeMs
          });
        }
      } catch {
        // File may have been moved or removed mid-scan
      }
    }
  };

  walk(rootDir);
  results.sort((a, b) => a.mtimeMs - b.mtimeMs || a.filename.localeCompare(b.filename));
  return results;
}

function moveFileFast(src: string, dest: string): void {
  try {
    fs.renameSync(src, dest);
  } catch (err: any) {
    if (err?.code === 'EXDEV') {
      fs.copyFileSync(src, dest);
      fs.unlinkSync(src);
    } else {
      throw err;
    }
  }
}

export function clearHotfolderStaleFiles(rootDir: string = HOTFOLDER_DIR): number {
  if (!fs.existsSync(rootDir)) return 0;
  let removed = 0;

  const cleanDir = (dir: string, isRoot: boolean) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        cleanDir(fullPath, false);
        try {
          if (fs.readdirSync(fullPath).length === 0) fs.rmdirSync(fullPath);
        } catch {}
      } else if (entry.isFile()) {
        try {
          fs.unlinkSync(fullPath);
          removed++;
        } catch {}
      }
    }
    if (!isRoot) {
      try {
        if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
      } catch {}
    }
  };

  cleanDir(rootDir, true);
  if (removed > 0) {
    console.log(`[Hotfolder] Cleared ${removed} stale file(s) before starting new session.`);
  }
  return removed;
}

class HotfolderService {
  private pollInterval: NodeJS.Timeout | null = null;
  private fsWatcher: fs.FSWatcher | null = null;
  private watchDebounce: NodeJS.Timeout | null = null;
  private isProcessing = false;
  private trackedFiles: Map<string, FileCandidate> = new Map();

  startWatcher(intervalMs: number = 150): void {
    if (this.pollInterval) return;

    if (!fs.existsSync(HOTFOLDER_DIR)) {
      fs.mkdirSync(HOTFOLDER_DIR, { recursive: true });
    }

    console.log(`📷 [Hotfolder] Watching for Canon EOS shots in: ${HOTFOLDER_DIR}`);

    try {
      this.fsWatcher = fs.watch(HOTFOLDER_DIR, { recursive: true }, () => {
        if (this.watchDebounce) clearTimeout(this.watchDebounce);
        this.watchDebounce = setTimeout(() => {
          this.scanFolder().catch(() => {});
        }, 40);
      });
    } catch {
      // Fallback to interval polling only if OS rejects recursive watch
    }

    this.pollInterval = setInterval(() => {
      this.scanFolder().catch((err) => {
        console.error('[Hotfolder] Scan error:', err);
      });
    }, intervalMs);
  }

  stopWatcher(): void {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
    if (this.watchDebounce) {
      clearTimeout(this.watchDebounce);
      this.watchDebounce = null;
    }
    if (this.fsWatcher) {
      try { this.fsWatcher.close(); } catch {}
      this.fsWatcher = null;
    }
  }

  getStatus(): { watching: boolean; hotfolderDir: string; trackedCount: number } {
    return {
      watching: this.pollInterval !== null,
      hotfolderDir: HOTFOLDER_DIR,
      trackedCount: this.trackedFiles.size
    };
  }

  private async scanFolder(): Promise<void> {
    if (this.isProcessing) return;
    this.isProcessing = true;

    try {
      if (!fs.existsSync(HOTFOLDER_DIR)) {
        fs.mkdirSync(HOTFOLDER_DIR, { recursive: true });
        return;
      }

      const files = collectHotfolderFiles(HOTFOLDER_DIR);
      const now = Date.now();

      for (const fileEntry of files) {
        const { filePath, filename, size } = fileEntry;
        const existing = this.trackedFiles.get(filePath);

        // If newly discovered, track size and wait one tick to confirm file transfer is complete
        if (!existing) {
          this.trackedFiles.set(filePath, {
            path: filePath,
            filename,
            size,
            lastChecked: now
          });
          continue;
        }

        // If file is still growing (Canon EOS Utility still writing), update tracked size
        if (size !== existing.size) {
          existing.size = size;
          existing.lastChecked = now;
          continue;
        }

        // File size is stable and has stabilized for at least 80ms
        if (now - existing.lastChecked >= 80) {
          // Try to acquire file by opening it
          let fd: number | null = null;
          try {
            fd = fs.openSync(filePath, 'r');
          } catch {
            // Still locked by EOS Utility
            continue;
          } finally {
            if (fd !== null) {
              try { fs.closeSync(fd); } catch {}
            }
          }

          // Process and ingest this stable photo
          this.trackedFiles.delete(filePath);
          await this.ingestPhoto(filePath, filename);
        }
      }

      // Cleanup trackedFiles that no longer exist
      for (const trackedPath of Array.from(this.trackedFiles.keys())) {
        if (!fs.existsSync(trackedPath)) {
          this.trackedFiles.delete(trackedPath);
        }
      }
    } finally {
      this.isProcessing = false;
    }
  }

  async ingestPhoto(sourcePath: string, originalFilename: string): Promise<void> {
    const db = getDatabase();

    // 1. Find active session (never fall back to stale zombie sessions when kiosk active session is finished)
    const kiosk = db.prepare('SELECT active_session_id FROM kiosks WHERE id = 1').get() as { active_session_id?: string } | undefined;
    let session: any = null;

    if (kiosk?.active_session_id) {
      session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(kiosk.active_session_id);
      if (session && session.status !== 'created' && session.status !== 'active') {
        session = null;
      }
    } else {
      const recentCutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      session = db.prepare("SELECT * FROM sessions WHERE status IN ('created', 'active') AND updated_at >= ? ORDER BY created_at DESC LIMIT 1").get(recentCutoff);
    }

    if (!session) {
      console.warn(`[Hotfolder] Photo received (${originalFilename}) but no active session found. Keeping in hotfolder.`);
      return;
    }

    // 2. Check if there is a fast-preview shot awaiting upgrade to full camera file
    const pendingPreview = db.prepare(`
      SELECT id, shot_index, file_path FROM captured_photos
      WHERE session_id = ? AND original_filename = ?
      ORDER BY shot_index ASC LIMIT 1
    `).get(session.id, PREVIEW_PENDING_FILENAME) as { id: number; shot_index: number; file_path: string } | undefined;

    let shotIndex: number;
    if (pendingPreview) {
      shotIndex = pendingPreview.shot_index;
    } else {
      const existingShots = db.prepare('SELECT shot_index FROM captured_photos WHERE session_id = ?').all(session.id) as { shot_index: number }[];
      const maxShots = Math.max(1, Number(session.photo_count) || 4);
      if (existingShots.length >= maxShots) {
        console.warn(`[Hotfolder] Ignoring extra shot (${originalFilename}) — session ${session.session_code} already has ${existingShots.length}/${maxShots} shots.`);
        try { fs.unlinkSync(sourcePath); } catch {}
        return;
      }
      const existingIndices = new Set(existingShots.map((s) => s.shot_index));
      shotIndex = 1;
      while (existingIndices.has(shotIndex)) {
        shotIndex++;
      }
    }

    const sessionDirs = getSessionDir(session.id);
    const timestamp = Date.now();
    const ext = path.extname(originalFilename).toLowerCase() || '.jpg';
    let destFilename = `shot_${shotIndex}_${timestamp}${ext}`;
    let destPath = path.join(sessionDirs.captured, destFilename);

    console.log(`[Hotfolder] ${pendingPreview ? 'Upgrading preview' : 'Processing Canon shot'} -> Session ${session.session_code}, Shot #${shotIndex}...`);

    try {
      // 3. Move pristine original file fast when no EXIF rotation is needed; otherwise save rotated high-quality JPEG
      const metadata = await sharp(sourcePath).metadata();
      let finalWidth = metadata.width || 1920;
      let finalHeight = metadata.height || 1080;

      if (metadata.orientation && metadata.orientation !== 1) {
        destFilename = `shot_${shotIndex}_${timestamp}.jpg`;
        destPath = path.join(sessionDirs.captured, destFilename);
        await sharp(sourcePath).rotate().jpeg({ quality: 95 }).toFile(destPath);
        if (metadata.orientation >= 5 && metadata.orientation <= 8 && metadata.width && metadata.height) {
          finalWidth = metadata.height;
          finalHeight = metadata.width;
        }
        try { fs.unlinkSync(sourcePath); } catch {}
      } else {
        moveFileFast(sourcePath, destPath);
      }

      // Remove empty EOS Utility date subfolder if applicable
      try {
        const parentDir = path.dirname(sourcePath);
        if (
          path.resolve(parentDir) !== path.resolve(HOTFOLDER_DIR) &&
          fs.existsSync(parentDir) &&
          fs.readdirSync(parentDir).length === 0
        ) {
          fs.rmdirSync(parentDir);
        }
      } catch {}

      // Generate lightweight base64 thumbnail for responsive UI preview
      const thumbBuffer = await sharp(destPath)
        .resize({ width: 480, withoutEnlargement: true })
        .jpeg({ quality: 75 })
        .toBuffer();
      const dataUrl = `data:image/jpeg;base64,${thumbBuffer.toString('base64')}`;
      const publicFilePath = `/storage/sessions/${session.id}/captured/${destFilename}`;
      const now = new Date().toISOString();

      // Update session status to active if was created
      if (session.status === 'created') {
        db.prepare("UPDATE sessions SET status = 'active', updated_at = ? WHERE id = ?").run(now, session.id);
      }

      if (pendingPreview) {
        if (pendingPreview.file_path && pendingPreview.file_path !== destPath && fs.existsSync(pendingPreview.file_path)) {
          try { fs.unlinkSync(pendingPreview.file_path); } catch {}
        }

        db.prepare(`
          UPDATE captured_photos
          SET file_path = ?, original_filename = ?, width = ?, height = ?
          WHERE id = ?
        `).run(destPath, originalFilename, finalWidth, finalHeight, pendingPreview.id);

        console.log(`📸 [Hotfolder] Shot #${shotIndex} upgraded to full camera resolution! (${finalWidth}x${finalHeight})`);

        broadcastEvent('photo_upgraded', {
          sessionId: session.id,
          photoId: pendingPreview.id,
          shotIndex,
          filePath: publicFilePath,
          originalFilename,
          dataUrl,
          width: finalWidth,
          height: finalHeight,
          source: 'canon_eos'
        });
        return;
      }

      const insertRes = db.prepare(`
        INSERT INTO captured_photos (session_id, shot_index, file_path, original_filename, width, height, is_selected, sort_order, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
      `).run(
        session.id,
        shotIndex,
        destPath,
        originalFilename,
        finalWidth,
        finalHeight,
        shotIndex,
        now
      );

      const photoId = Number(insertRes.lastInsertRowid);
      console.log(`📸 [Hotfolder] Shot #${shotIndex} captured and saved successfully! (${finalWidth}x${finalHeight})`);

      broadcastEvent('photo_captured', {
        sessionId: session.id,
        photoId,
        shotIndex,
        filePath: publicFilePath,
        originalFilename,
        dataUrl,
        width: finalWidth,
        height: finalHeight,
        totalShots: session.photo_count || 4,
        source: 'canon_eos'
      });
    } catch (err: any) {
      if (err?.code === 'EBUSY' || err?.code === 'EPERM') {
        console.warn(`[Hotfolder] File locked (${originalFilename}), will retry on next scan.`);
        return;
      }
      console.error(`[Hotfolder] Failed to ingest image ${sourcePath}:`, err);
    }
  }
}

export const hotfolderService = new HotfolderService();
