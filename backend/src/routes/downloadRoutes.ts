import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { qrService } from '../services/qrService.js';

export const downloadRouter = Router();

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// POST /api/download/create - Create QR code and secure token for a session
downloadRouter.post('/create', async (req, res, next) => {
  try {
    const { sessionId } = req.body;
    if (!sessionId) {
      res.status(400).json({ success: false, message: 'sessionId is required' });
      return;
    }

    const tokenInfo = await qrService.createDownloadToken(sessionId);
    res.json({
      success: true,
      data: tokenInfo
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/download/info/:token - API endpoint to validate token and return download details
downloadRouter.get('/info/:token', (req, res, next) => {
  try {
    const { token } = req.params;
    const result = qrService.validateToken(token);

    if (!result.valid) {
      res.status(404).json({ success: false, message: result.message });
      return;
    }

    res.json({
      success: true,
      data: {
        sessionId: result.sessionId,
        expiresAt: result.expiresAt,
        hasJpg: !!(result.finalPhoto && fs.existsSync(result.finalPhoto.jpgPath)),
        hasPng: !!(result.finalPhoto && fs.existsSync(result.finalPhoto.pngPath)),
        width: result.finalPhoto?.width,
        height: result.finalPhoto?.height
      }
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/download/:token/file/:type - Secure file streaming (type: 'jpg', 'png', or 'gif')
downloadRouter.get('/:token/file/:type', (req, res, next) => {
  try {
    const { token, type } = req.params;
    const result = qrService.validateToken(token);

    if (!result.valid || !result.finalPhoto) {
      res.status(404).send('Invalid or expired download link');
      return;
    }

    const tLower = type.toLowerCase();
    let filePath = result.finalPhoto.pngPath || result.finalPhoto.jpgPath;
    let contentType = 'image/png';
    let extension = 'png';

    if (tLower === 'mp4') {
      if (!result.finalPhoto.videoPath || !fs.existsSync(result.finalPhoto.videoPath)) {
        res.status(404).send('Live video not available for this session');
        return;
      }
      filePath = result.finalPhoto.videoPath;
      contentType = 'video/mp4';
      extension = 'mp4';
    } else if (tLower === 'gif') {
      if (!result.finalPhoto.gifPath || !fs.existsSync(result.finalPhoto.gifPath)) {
        res.status(404).send('GIF animation not available for this session');
        return;
      }
      filePath = result.finalPhoto.gifPath;
      contentType = 'image/gif';
      extension = 'gif';
    }

    if (!fs.existsSync(filePath)) {
      res.status(404).send('Photo file not found on kiosk server');
      return;
    }

    const sid = result.sessionId || 'session';
    const downloadFilename = `iSchool_MobiLib_${sid.substring(0, 8)}.${extension}`;
    const isDownload = req.query.download === '1';

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `${isDownload ? 'attachment' : 'inline'}; filename="${downloadFilename}"`);
    res.sendFile(path.resolve(filePath));
  } catch (err) {
    next(err);
  }
});

// GET /download/:token - Mobile-friendly HTML landing page for phone QR scan
downloadRouter.get('/:token', (req, res) => {
  const { token } = req.params;
  const result = qrService.validateToken(token);

  if (!result.valid || !result.finalPhoto) {
    const safeMsg = escapeHtml(result.message || 'This photo download session is no longer available.');
    res.status(404).send(`
      <!DOCTYPE html>
      <html lang="th">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Photo Not Available - iSchool x MobiLib</title>
        <style>
          body { font-family: 'Plus Jakarta Sans', 'Prompt', -apple-system, sans-serif; background: #FFF7ED; color: #0F172A; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; padding: 20px; text-align: center; }
          .card { background: white; padding: 32px 24px; border-radius: 20px; border: 2px solid #0F172A; box-shadow: 4px 4px 0 #CBD5E1; max-width: 400px; width: 100%; }
          h2 { margin-top: 0; color: #DC2626; font-size: 22px; }
          p { color: #475569; font-size: 15px; line-height: 1.5; }
        </style>
      </head>
      <body>
        <div class="card">
          <h2>Expired or Invalid Link</h2>
          <p>${safeMsg}</p>
        </div>
      </body>
      </html>
    `);
    return;
  }

  const pngDownloadUrl = `/api/download/${encodeURIComponent(token)}/file/png`;
  const gifDownloadUrl = `/api/download/${encodeURIComponent(token)}/file/gif`;
  const mp4DownloadUrl = `/api/download/${encodeURIComponent(token)}/file/mp4`;
  const hasVideo = !!(result.finalPhoto.videoPath && fs.existsSync(result.finalPhoto.videoPath));
  const hasGif = !hasVideo && !!(result.finalPhoto.gifPath && fs.existsSync(result.finalPhoto.gifPath));
  const hasMotion = hasVideo || hasGif;

  res.send(`
    <!DOCTYPE html>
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
          transition: background 0.15s, color 0.15s;
        }
        .tab-btn.active {
          background: #B91C1C;
          color: #FFFFFF;
        }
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
        .actions {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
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
          transition: transform 0.15s ease, background 0.15s ease;
          border: 1.5px solid rgba(255, 255, 255, 0.35);
          cursor: pointer;
        }
        .btn-primary {
          background: linear-gradient(135deg, #B91C1C 0%, #991B1B 100%);
          color: #FFFFFF;
          box-shadow: 0 6px 18px rgba(185, 28, 28, 0.25);
        }
        .btn-primary:active {
          background: #7F1D1D;
          transform: scale(0.98);
        }
        .btn-gif {
          background: linear-gradient(135deg, #166534 0%, #14532D 100%);
          color: #FFFFFF;
          box-shadow: 0 6px 18px rgba(22, 101, 52, 0.22);
        }
        .btn-gif:active {
          background: #052E16;
          transform: scale(0.98);
        }
        .footer-note {
          margin-top: 20px;
          font-size: 12px;
          color: #64748B;
          line-height: 1.6;
        }
      </style>
    </head>
    <body>
      <div class="container">
        <img
          src="/storage/logos/logo_ischool_x_mobilib.png"
          alt="iSchool x MobiLib"
          style="height: 44px; width: auto; display: block; margin: 0 auto 16px;"
        />

        ${hasMotion ? `
        <div class="tab-bar">
          <button class="tab-btn active" onclick="switchTab('photo')">รูปถ่าย (PNG)</button>
          <button class="tab-btn" onclick="switchTab('motion')">${hasVideo ? 'วิดีโอ (MP4)' : 'ภาพเคลื่อนไหว (GIF)'}</button>
        </div>
        ` : ''}

        <div class="preview-wrapper">
          <img id="main-preview" class="preview-img" src="${pngDownloadUrl}" alt="iSchool MobiLib Photo">
          ${hasVideo ? `<video id="video-preview" class="preview-img" style="display:none;" src="${mp4DownloadUrl}" autoplay loop muted playsinline></video>` : ''}
        </div>

        <div class="actions">
          <a href="${pngDownloadUrl}?download=1" download class="btn btn-primary">
            <svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            ดาวน์โหลดรูปภาพ (PNG ไม่ลดคุณภาพ)
          </a>

          ${hasVideo ? `
          <a href="${mp4DownloadUrl}?download=1" download class="btn btn-gif">
            <svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"/></svg>
            ดาวน์โหลดวิดีโอ Live (MP4)
          </a>
          ` : hasGif ? `
          <a href="${gifDownloadUrl}?download=1" download class="btn btn-gif">
            <svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"/></svg>
            ดาวน์โหลดภาพเคลื่อนไหว (Boomerang GIF)
          </a>
          ` : ''}
        </div>

        <div class="footer-note">
          แตะค้างที่ภาพเพื่อกด "บันทึกรูปภาพ" ลงอัลบั้มมือถือได้เลย<br>
          ภาพถ่ายจะถูกลบอัตโนมัติตามนโยบายความเป็นส่วนตัว
        </div>
      </div>

      <script>
        function switchTab(type) {
          const preview = document.getElementById('main-preview');
          const videoPreview = document.getElementById('video-preview');
          const btns = document.querySelectorAll('.tab-btn');
          btns.forEach(b => b.classList.remove('active'));

          if (type === 'motion') {
            btns[1].classList.add('active');
            if (${hasVideo ? 'true' : 'false'} && videoPreview) {
              preview.style.display = 'none';
              videoPreview.style.display = 'block';
              videoPreview.play().catch(function() {});
            } else {
              preview.src = '${gifDownloadUrl}';
            }
          } else {
            btns[0].classList.add('active');
            if (videoPreview) videoPreview.style.display = 'none';
            preview.style.display = 'block';
            preview.src = '${pngDownloadUrl}';
          }
        }
      </script>
    </body>
    </html>
  `);
});
