import crypto from 'node:crypto';
import QRCode from 'qrcode';
import fs from 'node:fs';
import path from 'node:path';
import { getDatabase } from '../config/database.js';
import { getLocalIpAddress } from '../database/seed.js';
import { getSessionDir } from '../config/paths.js';
import { cloudUploadService } from './cloudUploadService.js';

export interface DownloadTokenInfo {
  token: string;
  sessionId: string;
  downloadUrl: string;
  qrDataUrl: string;
  expiresAt: string;
  downloadCount: number;
}

class QrDownloadService {
  /**
   * Determine the best base URL for QR codes that mobile phones can reach
   */
  getBaseUrl(): string {
    const db = getDatabase();

    // Check system_settings for custom public domain or base URL
    const customUrlRow = db.prepare('SELECT value FROM system_settings WHERE key = ?').get('custom_base_url') as { value: string } | undefined;
    if (customUrlRow && customUrlRow.value.trim().length > 0) {
      return customUrlRow.value.trim().replace(/\/$/, '');
    }

    // Check configured LAN IP or auto-detect
    const lanIpRow = db.prepare('SELECT value FROM system_settings WHERE key = ?').get('server_lan_ip') as { value: string } | undefined;
    const ip = (lanIpRow && lanIpRow.value) ? lanIpRow.value : getLocalIpAddress();

    const portRow = db.prepare('SELECT value FROM system_settings WHERE key = ?').get('server_port') as { value: string } | undefined;
    const port = portRow ? portRow.value : '5000';

    return `http://${ip}:${port}`;
  }

  /**
   * Create or fetch a unique download token and generate QR code
   */
  async createDownloadToken(sessionId: string): Promise<DownloadTokenInfo> {
    const db = getDatabase();
    const now = new Date();

    const currentBaseUrl = this.getBaseUrl();

    // Check if an unexpired token already exists for this session
    const existing = db.prepare(`
      SELECT token, download_url, qr_data_url, expires_at, download_count
      FROM download_tokens
      WHERE session_id = ? AND expires_at > ?
      ORDER BY id DESC LIMIT 1
    `).get(sessionId, now.toISOString()) as any;

    const expRow = db.prepare('SELECT value FROM system_settings WHERE key = ?').get('qr_expiration_hours') as { value: string } | undefined;
    const expirationHours = expRow ? parseInt(expRow.value, 10) || 24 : 24;

    const token = existing?.token || crypto.randomBytes(16).toString('hex');
    const expiresAt = existing?.expires_at || new Date(now.getTime() + expirationHours * 60 * 60 * 1000).toISOString();

    const cloudConfig = cloudUploadService.getConfig();
    const expectedCloudPrefix = cloudConfig.baseUrl ? `${cloudConfig.baseUrl}/download/${token}` : '';

    // Reuse existing QR if it already points to the expected cloud URL or current local/tunnel base URL
    if (existing) {
      const matchesTarget = expectedCloudPrefix
        ? existing.download_url === expectedCloudPrefix
        : existing.download_url && existing.download_url.startsWith(currentBaseUrl);
      if (matchesTarget) {
        return {
          token: existing.token,
          sessionId,
          downloadUrl: existing.download_url,
          qrDataUrl: existing.qr_data_url,
          expiresAt: existing.expires_at,
          downloadCount: existing.download_count
        };
      }
    }

    let downloadUrl = `${currentBaseUrl}/download/${token}`;
    if (cloudUploadService.isConfigured()) {
      try {
        const finalRow = db.prepare(`
          SELECT f.final_png_path, s.session_code
          FROM sessions s
          LEFT JOIN final_photos f ON f.session_id = s.id
          WHERE s.id = ?
          ORDER BY f.id DESC LIMIT 1
        `).get(sessionId) as { final_png_path?: string; session_code?: string } | undefined;

        let videoPath: string | undefined;
        try {
          const sessionDirs = getSessionDir(sessionId);
          if (fs.existsSync(sessionDirs.final)) {
            const mp4 = fs.readdirSync(sessionDirs.final).find((f) => f.endsWith('.mp4'));
            if (mp4) videoPath = path.join(sessionDirs.final, mp4);
          }
        } catch {}

        const cloudUrl = await cloudUploadService.uploadSession({
          token,
          sessionId,
          sessionCode: finalRow?.session_code,
          expiresAt,
          pngPath: finalRow?.final_png_path,
          videoPath
        });
        if (cloudUrl) {
          downloadUrl = cloudUrl;
        }
      } catch (err) {
        console.warn('[QrDownloadService] Cloud upload failed, falling back to local URL:', err);
      }
    }

    const qrDataUrl = await QRCode.toDataURL(downloadUrl, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 400,
      color: {
        dark: '#1A1A1A',
        light: '#FFFFFF'
      }
    });

    if (existing) {
      db.prepare(`
        UPDATE download_tokens
        SET download_url = ?, qr_data_url = ?
        WHERE token = ?
      `).run(downloadUrl, qrDataUrl, token);
      return {
        token,
        sessionId,
        downloadUrl,
        qrDataUrl,
        expiresAt,
        downloadCount: existing.download_count
      };
    }

    db.prepare(`
      INSERT INTO download_tokens (session_id, token, download_url, qr_data_url, expires_at, download_count, created_at)
      VALUES (?, ?, ?, ?, ?, 0, ?)
    `).run(sessionId, token, downloadUrl, qrDataUrl, expiresAt, now.toISOString());

    return {
      token,
      sessionId,
      downloadUrl,
      qrDataUrl,
      expiresAt,
      downloadCount: 0
    };
  }

  /**
   * Validate token and return session final photo details
   */
  validateToken(token: string): {
    valid: boolean;
    sessionId?: string;
    finalPhoto?: {
      jpgPath: string;
      pngPath: string;
      gifPath?: string;
      videoPath?: string;
      width: number;
      height: number;
      createdAt: string;
    };
    expiresAt?: string;
    message?: string;
  } {
    const db = getDatabase();
    const now = new Date().toISOString();

    const record = db.prepare(`
      SELECT t.session_id, t.expires_at, t.download_count,
             f.final_jpg_path, f.final_png_path, f.width, f.height, f.created_at
      FROM download_tokens t
      LEFT JOIN final_photos f ON t.session_id = f.session_id
      WHERE t.token = ?
    `).get(token) as any;

    if (!record) {
      return { valid: false, message: 'Invalid download link. Photo not found.' };
    }

    if (record.expires_at < now) {
      return { valid: false, message: 'This download link has expired for your privacy.' };
    }

    // Increment download count
    db.prepare('UPDATE download_tokens SET download_count = download_count + 1 WHERE token = ?').run(token);

    // Discover MP4 / GIF file in session directory if available
    let gifPath: string | undefined = undefined;
    let videoPath: string | undefined = undefined;
    try {
      const sessionDirs = getSessionDir(record.session_id);
      if (fs.existsSync(sessionDirs.final)) {
        const files = fs.readdirSync(sessionDirs.final);
        const mp4File = files.find((f) => f.endsWith('.mp4'));
        if (mp4File) {
          videoPath = path.join(sessionDirs.final, mp4File);
        }
        const gifFile = files.find((f) => f.endsWith('.gif'));
        if (gifFile) {
          gifPath = path.join(sessionDirs.final, gifFile);
        }
      }
    } catch (e) {
      console.warn('Could not read session final directory:', e);
    }

    return {
      valid: true,
      sessionId: record.session_id,
      finalPhoto: {
        jpgPath: record.final_jpg_path,
        pngPath: record.final_png_path,
        gifPath,
        videoPath,
        width: record.width,
        height: record.height,
        createdAt: record.created_at
      },
      expiresAt: record.expires_at
    };
  }
}

export const qrService = new QrDownloadService();
