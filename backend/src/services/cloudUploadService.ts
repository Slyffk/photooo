import fs from 'node:fs';
import { Readable } from 'node:stream';
import { getDatabase } from '../config/database.js';

export interface CloudUploadPayload {
  token: string;
  sessionId: string;
  sessionCode?: string;
  expiresAt: string;
  pngPath?: string;
  videoPath?: string;
}

class CloudUploadService {
  getConfig(): { baseUrl: string; secret: string } {
    let dbUrl = '';
    try {
      const db = getDatabase();
      const row = db
        .prepare('SELECT value FROM system_settings WHERE key = ?')
        .get('cloud_download_url') as { value: string } | undefined;
      dbUrl = row?.value?.trim() || '';
    } catch {}

    const envUrl = (process.env.CLOUD_DOWNLOAD_BASE_URL || '').trim();
    const baseUrl = (dbUrl || envUrl).replace(/\/$/, '');
    const secret = (process.env.CLOUD_UPLOAD_SECRET || '').trim();

    return { baseUrl, secret };
  }

  isConfigured(): boolean {
    const { baseUrl, secret } = this.getConfig();
    return Boolean(baseUrl && secret);
  }

  private async putFile(
    baseUrl: string,
    secret: string,
    token: string,
    kind: 'png' | 'mp4',
    filePath: string,
    contentType: string,
    expiresAt: string
  ): Promise<void> {
    const stat = fs.statSync(filePath);
    const stream = Readable.toWeb(fs.createReadStream(filePath)) as ReadableStream;
    const response = await fetch(`${baseUrl}/api/upload/${encodeURIComponent(token)}/${kind}`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${secret}`,
        'Content-Type': contentType,
        'Content-Length': String(stat.size),
        'X-Expires-At': expiresAt
      },
      body: stream,
      duplex: 'half',
      signal: AbortSignal.timeout(30_000)
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Cloud upload ${kind} failed (${response.status}): ${errText}`);
    }
  }

  async uploadSession(payload: CloudUploadPayload): Promise<string | null> {
    const { baseUrl, secret } = this.getConfig();
    if (!baseUrl || !secret) return null;

    const hasPng = Boolean(payload.pngPath && fs.existsSync(payload.pngPath));
    const hasVideo = Boolean(payload.videoPath && fs.existsSync(payload.videoPath));
    if (!hasPng && !hasVideo) return null;

    const uploads: Promise<void>[] = [];
    if (hasPng && payload.pngPath) {
      uploads.push(
        this.putFile(baseUrl, secret, payload.token, 'png', payload.pngPath, 'image/png', payload.expiresAt)
      );
    }
    if (hasVideo && payload.videoPath) {
      uploads.push(
        this.putFile(baseUrl, secret, payload.token, 'mp4', payload.videoPath, 'video/mp4', payload.expiresAt)
      );
    }

    await Promise.all(uploads);

    // Write meta.json last so download links only resolve after media objects finish uploading
    const metaBody = JSON.stringify({
      sessionId: payload.sessionId,
      sessionCode: payload.sessionCode,
      expiresAt: payload.expiresAt,
      hasPng,
      hasVideo,
      createdAt: new Date().toISOString()
    });

    const metaRes = await fetch(`${baseUrl}/api/upload/${encodeURIComponent(payload.token)}/meta`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${secret}`,
        'Content-Type': 'application/json; charset=utf-8',
        'X-Expires-At': payload.expiresAt
      },
      body: metaBody,
      signal: AbortSignal.timeout(15_000)
    });

    if (!metaRes.ok) {
      const errText = await metaRes.text().catch(() => '');
      throw new Error(`Cloud upload meta failed (${metaRes.status}): ${errText}`);
    }

    return `${baseUrl}/download/${payload.token}`;
  }
}

export const cloudUploadService = new CloudUploadService();
