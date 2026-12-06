import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import ffmpegStatic from 'ffmpeg-static';
import { getSessionDir } from '../config/paths.js';

export interface BoomerangVideoOptions {
  maxDimension?: number;
  frameDurationSec?: number;
  loops?: number;
  crf?: number;
}

function runFfmpeg(ffmpegBin: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(ffmpegBin, args, { timeout: 60_000, windowsHide: true }, (err, _stdout, stderr) => {
      if (err) {
        reject(new Error(`FFmpeg failed: ${stderr || err.message}`));
        return;
      }
      resolve();
    });
  });
}

/**
 * Generate a visually lossless Boomerang MP4 (H.264 / yuv420p / faststart)
 * from high-resolution session captures so customers can post directly to IG Stories.
 */
export async function generateSessionBoomerangVideo(
  sessionId: string,
  photoPaths: string[],
  options: BoomerangVideoOptions = {}
): Promise<{ videoPath: string; filename: string }> {
  const ffmpegBin = ffmpegStatic;
  if (!ffmpegBin || !fs.existsSync(ffmpegBin)) {
    throw new Error('ffmpeg-static binary not available');
  }

  const {
    maxDimension = 1920,
    frameDurationSec = 0.38,
    loops = 2,
    crf = 14
  } = options;

  const validPaths = photoPaths.filter((p) => p && fs.existsSync(p));
  if (validPaths.length === 0) {
    throw new Error('No valid photo files provided for Boomerang video generation');
  }

  // Derive target dimensions from first rotated frame (cap longest edge to 1920px for mobile H.264 compatibility, force even dims)
  const firstMeta = await sharp(validPaths[0]).rotate().metadata();
  const srcW = firstMeta.width || 1920;
  const srcH = firstMeta.height || 1280;
  const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
  const width = Math.max(2, Math.floor((srcW * scale) / 2) * 2);
  const height = Math.max(2, Math.floor((srcH * scale) / 2) * 2);

  const sessionDirs = getSessionDir(sessionId);
  const timestamp = Date.now();
  const tempDir = path.join(sessionDirs.final, `_tmp_boomerang_${timestamp}`);
  fs.mkdirSync(tempDir, { recursive: true });

  const filename = `boomerang_${sessionId}_${timestamp}.mp4`;
  const videoPath = path.join(sessionDirs.final, filename);

  try {
    // 1. Export lossless temporary PNG frames so no intermediate JPEG compression degrades quality
    const frameFiles: string[] = [];
    for (let i = 0; i < validPaths.length; i++) {
      const framePath = path.join(tempDir, `frame_${String(i).padStart(2, '0')}.png`);
      await sharp(validPaths[i])
        .rotate()
        .resize(width, height, {
          fit: 'cover',
          position: 'center',
          kernel: sharp.kernel.lanczos3
        })
        .png({ compressionLevel: 1 })
        .toFile(framePath);
      frameFiles.push(framePath);
    }

    // 2. Build Boomerang order (forward + reverse) repeated for smooth IG Story length
    const cycle =
      frameFiles.length > 2
        ? [...frameFiles, ...frameFiles.slice(1, -1).reverse()]
        : frameFiles.length === 2
        ? [...frameFiles]
        : [frameFiles[0]];

    const sequence: string[] = [];
    if (frameFiles.length === 1) {
      sequence.push(frameFiles[0]);
    } else {
      for (let l = 0; l < loops; l++) {
        sequence.push(...cycle);
      }
    }

    const dur = frameFiles.length === 1 ? 3.0 : frameDurationSec;
    const lines: string[] = [];
    for (const f of sequence) {
      const escaped = f.replace(/\\/g, '/').replace(/'/g, "'\\''");
      lines.push(`file '${escaped}'`);
      lines.push(`duration ${dur}`);
    }
    // FFmpeg concat demuxer requires the final file listed again without duration
    const lastEscaped = sequence[sequence.length - 1].replace(/\\/g, '/').replace(/'/g, "'\\''");
    lines.push(`file '${lastEscaped}'`);

    const concatFile = path.join(tempDir, 'frames.txt');
    fs.writeFileSync(concatFile, lines.join('\n'), 'utf8');

    // 3. Encode H.264 visually lossless MP4 with faststart for mobile & IG Story playback
    await runFfmpeg(ffmpegBin, [
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      concatFile,
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      String(crf),
      '-pix_fmt',
      'yuv420p',
      '-profile:v',
      'high',
      '-level',
      '4.1',
      '-movflags',
      '+faststart',
      '-r',
      '30',
      '-an',
      videoPath
    ]);

    return { videoPath, filename };
  } finally {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {}
  }
}
