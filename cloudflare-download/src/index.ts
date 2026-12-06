interface SessionMeta {
  sessionId: string;
  sessionCode?: string;
  expiresAt: string;
  hasPng: boolean;
  hasVideo: boolean;
  createdAt: string;
}

type WorkerEnv = Env & {
  UPLOAD_SECRET?: string;
};

const TOKEN_RE = /^[a-f0-9]{16,64}$/i;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function sha256(value: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
}

async function isAuthorized(request: Request, secret?: string): Promise<boolean> {
  if (!secret) return false;
  const authHeader = request.headers.get('Authorization') || '';
  const expected = `Bearer ${secret}`;
  const [a, b] = await Promise.all([sha256(authHeader), sha256(expected)]);
  const subtleAny = crypto.subtle as SubtleCrypto & {
    timingSafeEqual?: (a: ArrayBuffer, b: ArrayBuffer) => boolean;
  };
  if (typeof subtleAny.timingSafeEqual === 'function') {
    return subtleAny.timingSafeEqual(a, b);
  }
  const va = new Uint8Array(a);
  const vb = new Uint8Array(b);
  let diff = va.length ^ vb.length;
  for (let i = 0; i < va.length; i++) {
    diff |= va[i] ^ vb[i];
  }
  return diff === 0;
}

function renderNotFoundPage(message: string): string {
  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Photo Not Available - iSchool x MobiLib</title>
  <style>
    body { font-family: 'Plus Jakarta Sans', 'Prompt', -apple-system, sans-serif; background: #FFF7ED; color: #0F172A; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; text-align: center; }
    .card { background: white; padding: 32px 24px; border-radius: 20px; border: 2px solid #0F172A; box-shadow: 4px 4px 0 #CBD5E1; max-width: 400px; width: 100%; }
    h2 { margin-top: 0; color: #DC2626; font-size: 22px; }
    p { color: #475569; font-size: 15px; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="card">
    <h2>ลิงก์หมดอายุหรือไม่ถูกต้อง</h2>
    <p>${escapeHtml(message)}</p>
  </div>
</body>
</html>`;
}

function renderDownloadPage(token: string, meta: SessionMeta): string {
  const safeToken = encodeURIComponent(token);
  const pngUrl = `/api/download/${safeToken}/file/png`;
  const mp4Url = `/api/download/${safeToken}/file/mp4`;
  const expiresLabel = new Date(meta.expiresAt).toLocaleString('th-TH', {
    timeZone: 'Asia/Bangkok',
    dateStyle: 'medium',
    timeStyle: 'short'
  });

  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <title>iSchool x MobiLib Photo Booth - Download</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;600;700;800&family=Prompt:wght@400;500;600;700&display=swap" rel="stylesheet">
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px 16px;
      background-color: #F4F8FC;
      background-image:
        radial-gradient(circle at 15% 10%, rgba(185, 28, 28, 0.08) 0%, transparent 35%),
        radial-gradient(circle at 85% 12%, rgba(22, 101, 52, 0.09) 0%, transparent 35%),
        linear-gradient(180deg, #F8FBFF 0%, #EAF2F9 100%);
      color: #0F172A;
      font-family: 'Plus Jakarta Sans', 'Prompt', -apple-system, sans-serif;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .container {
      max-width: 440px;
      width: 100%;
      background: rgba(255, 255, 255, 0.96);
      border-radius: 24px;
      padding: 24px 20px;
      box-shadow: 0 12px 32px rgba(15, 23, 42, 0.08);
      border: 1.5px solid #CFE0EE;
      text-align: center;
    }
    .brand { font-size: 16px; font-weight: 800; color: #B91C1C; letter-spacing: -0.02em; margin-bottom: 14px; }
    .tab-bar {
      display: flex;
      background: #F0FDF4;
      padding: 4px;
      border-radius: 14px;
      margin-bottom: 16px;
      gap: 4px;
      border: 1px solid #BBF7D0;
    }
    .tab-btn {
      flex: 1;
      padding: 10px;
      border: none;
      background: transparent;
      font-family: inherit;
      font-size: 14px;
      font-weight: 700;
      color: #475569;
      border-radius: 10px;
      cursor: pointer;
    }
    .tab-btn.active { background: #B91C1C; color: #FFFFFF; }
    .preview-wrapper {
      background: #F8FBFF;
      border-radius: 16px;
      padding: 12px;
      margin-bottom: 20px;
      display: flex;
      justify-content: center;
      align-items: center;
      min-height: 280px;
      border: 1.5px solid #DCEAF5;
      overflow: hidden;
    }
    .preview-img {
      max-width: 100%;
      max-height: 440px;
      border-radius: 10px;
      object-fit: contain;
    }
    .actions { display: flex; flex-direction: column; gap: 10px; }
    .btn {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      width: 100%;
      padding: 15px;
      border-radius: 14px;
      font-size: 15px;
      font-weight: 700;
      text-decoration: none;
      border: 1.5px solid rgba(255, 255, 255, 0.35);
      cursor: pointer;
    }
    .btn-primary { background: linear-gradient(135deg, #B91C1C 0%, #991B1B 100%); color: #FFFFFF; box-shadow: 0 6px 18px rgba(185, 28, 28, 0.25); }
    .btn-boomerang { background: linear-gradient(135deg, #166534 0%, #14532D 100%); color: #FFFFFF; box-shadow: 0 6px 18px rgba(22, 101, 52, 0.22); }
    .footer-note { margin-top: 20px; font-size: 12px; color: #64748B; line-height: 1.6; }
  </style>
</head>
<body>
  <div class="container">
    <div class="brand">iSchool x MobiLib Photo Booth</div>
    ${meta.hasVideo ? `
    <div class="tab-bar">
      <button class="tab-btn active" onclick="switchTab('photo')">รูปถ่าย (PNG)</button>
      <button class="tab-btn" onclick="switchTab('boomerang')">ภาพ Boomerang</button>
    </div>` : ''}
    <div class="preview-wrapper">
      <img id="main-preview" class="preview-img" src="${pngUrl}" alt="iSchool MobiLib Photo">
      ${meta.hasVideo ? `<video id="video-preview" class="preview-img" style="display:none;" src="${mp4Url}" autoplay loop muted playsinline></video>` : ''}
    </div>
    <div class="actions">
      <a href="${pngUrl}?download=1" download class="btn btn-primary">
        ดาวน์โหลดรูปภาพ (PNG ไม่ลดคุณภาพ)
      </a>
      ${meta.hasVideo ? `
      <a href="${mp4Url}?download=1" download class="btn btn-boomerang">
        ดาวน์โหลดภาพ Boomerang
      </a>` : ''}
    </div>
    <div class="footer-note">
      แตะค้างที่ภาพเพื่อบันทึก หรือกดปุ่มดาวน์โหลดด้านบน (ลง IG Story ได้ทันที)<br>
      ดาวน์โหลดได้ถึง ${escapeHtml(expiresLabel)} (ภายใน 24 ชม.)
    </div>
  </div>
  <script>
    function switchTab(type) {
      var preview = document.getElementById('main-preview');
      var videoPreview = document.getElementById('video-preview');
      var btns = document.querySelectorAll('.tab-btn');
      btns.forEach(function(b) { b.classList.remove('active'); });
      if (type === 'boomerang' && videoPreview) {
        btns[1].classList.add('active');
        preview.style.display = 'none';
        videoPreview.style.display = 'block';
        videoPreview.play().catch(function() {});
      } else {
        btns[0].classList.add('active');
        if (videoPreview) videoPreview.style.display = 'none';
        preview.style.display = 'block';
      }
    }
  </script>
</body>
</html>`;
}

async function readMeta(bucket: R2Bucket, token: string): Promise<SessionMeta | null> {
  const obj = await bucket.get(`${token}/meta.json`);
  if (!obj) return null;
  try {
    return (await obj.json()) as SessionMeta;
  } catch {
    return null;
  }
}

function isExpired(meta: SessionMeta | null): boolean {
  if (!meta?.expiresAt) return true;
  const expiryMs = Date.parse(meta.expiresAt);
  return Number.isNaN(expiryMs) || Date.now() > expiryMs;
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === '/health') {
      return Response.json({ ok: true, service: 'photobooth-cloud-download' });
    }

    // PUT /api/upload/:token/:kind (kind = png | mp4 | meta)
    const uploadMatch = pathname.match(/^\/api\/upload\/([^/]+)\/(png|mp4|meta)$/);
    if (uploadMatch && request.method === 'PUT') {
      if (!(await isAuthorized(request, env.UPLOAD_SECRET))) {
        return Response.json({ success: false, message: 'Unauthorized' }, { status: 401 });
      }
      const [, token, kind] = uploadMatch;
      if (!TOKEN_RE.test(token)) {
        return Response.json({ success: false, message: 'Invalid token' }, { status: 400 });
      }
      if (!request.body) {
        return Response.json({ success: false, message: 'Empty body' }, { status: 400 });
      }

      const expiresAt = request.headers.get('X-Expires-At') || new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      const keyMap: Record<string, { key: string; contentType: string }> = {
        png: { key: `${token}/final.png`, contentType: 'image/png' },
        mp4: { key: `${token}/boomerang.mp4`, contentType: 'video/mp4' },
        meta: { key: `${token}/meta.json`, contentType: 'application/json; charset=utf-8' }
      };
      const target = keyMap[kind];

      await env.PHOTOBOOTH_BUCKET.put(target.key, request.body, {
        httpMetadata: { contentType: target.contentType },
        customMetadata: { expiresAt }
      });

      console.log(JSON.stringify({ event: 'cloud_upload', token, kind, expiresAt }));
      return Response.json({ success: true, key: target.key });
    }

    // GET /download/:token
    const pageMatch = pathname.match(/^\/download\/([^/]+)$/);
    if (pageMatch && request.method === 'GET') {
      const token = decodeURIComponent(pageMatch[1]);
      if (!TOKEN_RE.test(token)) {
        return new Response(renderNotFoundPage('Invalid download link.'), {
          status: 404,
          headers: { 'Content-Type': 'text/html; charset=utf-8' }
        });
      }

      const meta = await readMeta(env.PHOTOBOOTH_BUCKET, token);
      if (!meta || isExpired(meta)) {
        return new Response(renderNotFoundPage('This download link has expired after 24 hours.'), {
          status: 404,
          headers: { 'Content-Type': 'text/html; charset=utf-8' }
        });
      }

      return new Response(renderDownloadPage(token, meta), {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'private, max-age=60'
        }
      });
    }

    // GET /api/download/:token/file/:type (png | mp4)
    const fileMatch = pathname.match(/^\/api\/download\/([^/]+)\/file\/(png|mp4)$/);
    if (fileMatch && (request.method === 'GET' || request.method === 'HEAD')) {
      const token = decodeURIComponent(fileMatch[1]);
      const type = fileMatch[2];
      if (!TOKEN_RE.test(token)) {
        return new Response('Invalid download link', { status: 404 });
      }

      const meta = await readMeta(env.PHOTOBOOTH_BUCKET, token);
      if (!meta || isExpired(meta)) {
        return new Response('Invalid or expired download link', { status: 404 });
      }

      const isMp4 = type === 'mp4';
      const key = isMp4 ? `${token}/boomerang.mp4` : `${token}/final.png`;
      const contentType = isMp4 ? 'video/mp4' : 'image/png';
      const ext = isMp4 ? 'mp4' : 'png';
      const prefix = isMp4 ? 'iSchool_MobiLib_Boomerang' : 'iSchool_MobiLib';
      const filename = `${prefix}_${(meta.sessionCode || token).slice(0, 8)}.${ext}`;
      const isDownload = url.searchParams.get('download') === '1';

      // Forward Range header so iOS Safari <video> streams cleanly
      const object = await env.PHOTOBOOTH_BUCKET.get(key, {
        range: request.headers
      });
      if (!object) {
        return new Response('File not found', { status: 404 });
      }

      const headers = new Headers();
      object.writeHttpMetadata(headers);
      headers.set('Content-Type', contentType);
      headers.set('Accept-Ranges', 'bytes');
      headers.set('Cache-Control', 'public, max-age=3600');
      headers.set(
        'Content-Disposition',
        `${isDownload ? 'attachment' : 'inline'}; filename="${filename}"`
      );
      if (object.range && 'offset' in object.range) {
        const start = object.range.offset ?? 0;
        const length = object.range.length ?? object.size - start;
        const end = start + length - 1;
        headers.set('Content-Range', `bytes ${start}-${end}/${object.size}`);
        headers.set('Content-Length', String(length));
      } else {
        headers.set('Content-Length', String(object.size));
      }

      const status = request.headers.has('Range') && object.range ? 206 : 200;
      return new Response(request.method === 'HEAD' ? null : object.body, { status, headers });
    }

    return new Response('Not Found', { status: 404 });
  },

  async scheduled(_controller: ScheduledController, env: WorkerEnv): Promise<void> {
    const now = Date.now();
    let cursor: string | undefined;
    let deleted = 0;

    do {
      const listed = await env.PHOTOBOOTH_BUCKET.list({ cursor, include: ['customMetadata'] });
      const keysToDelete: string[] = [];

      for (const obj of listed.objects) {
        const expRaw = obj.customMetadata?.expiresAt;
        const expMs = expRaw ? Date.parse(expRaw) : obj.uploaded.getTime() + 24 * 60 * 60 * 1000;
        if (!Number.isNaN(expMs) && now > expMs) {
          keysToDelete.push(obj.key);
        }
      }

      if (keysToDelete.length > 0) {
        await env.PHOTOBOOTH_BUCKET.delete(keysToDelete);
        deleted += keysToDelete.length;
      }
      cursor = listed.truncated ? listed.cursor : undefined;
    } while (cursor);

    console.log(JSON.stringify({ event: 'scheduled_cleanup', deleted }));
  }
} satisfies ExportedHandler<WorkerEnv>;
