import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import sharp from 'sharp';
import { getDatabase } from '../config/database.js';
import { TEMPLATES_DIR } from '../config/paths.js';
import { requireAdminAuth } from '../middleware/auth.js';

export const templateRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB max lossless PNG
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === 'image/png' || file.originalname.toLowerCase().endsWith('.png')) {
      cb(null, true);
    } else {
      cb(new Error('Only lossless PNG files are allowed'));
    }
  }
});

interface DetectedSlot {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  shotIndex: number;
}

/**
 * Scan raw RGBA pixels for contiguous transparent holes (alpha < 10) and map shotIndex.
 */
export function detectTransparentSlots(
  rgba: Buffer,
  w: number,
  h: number,
  duplicateStrip: boolean
): DetectedSlot[] {
  const minArea = Math.max(4000, Math.round(w * h * 0.015));
  const visited = new Uint8Array(w * h);
  const rawBoxes: Array<{ x: number; y: number; width: number; height: number }> = [];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const start = y * w + x;
      if (visited[start] || rgba[start * 4 + 3] >= 10) continue;

      const stack = [start];
      visited[start] = 1;
      let minX = x, maxX = x, minY = y, maxY = y, count = 0;

      while (stack.length > 0) {
        const cur = stack.pop()!;
        const cx = cur % w;
        const cy = (cur / w) | 0;
        count++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        const neighbors = [cur - 1, cur + 1, cur - w, cur + w];
        for (const n of neighbors) {
          if (n < 0 || n >= w * h || visited[n]) continue;
          if (Math.abs((n % w) - cx) > 1) continue;
          if (rgba[n * 4 + 3] < 10) {
            visited[n] = 1;
            stack.push(n);
          }
        }
      }

      if (count >= minArea) {
        rawBoxes.push({
          x: minX,
          y: minY,
          width: maxX - minX + 1,
          height: maxY - minY + 1
        });
      }
    }
  }

  // Split duplicate strips top-vs-bottom when landscape (w > h), left-vs-right when portrait
  if (duplicateStrip && rawBoxes.length >= 2 && rawBoxes.length % 2 === 0) {
    const isLandscape = w > h;
    const mid = (isLandscape ? h : w) / 2;
    const inFirstHalf = (b: { x: number; y: number; width: number; height: number }) =>
      (isLandscape ? b.y + b.height / 2 : b.x + b.width / 2) < mid;
    const byMainAxis = (a: { x: number; y: number }, b: { x: number; y: number }) =>
      isLandscape ? a.x - b.x : a.y - b.y;
    const first = rawBoxes.filter(inFirstHalf).sort(byMainAxis);
    const second = rawBoxes.filter((b) => !inFirstHalf(b)).sort(byMainAxis);
    if (first.length === second.length && first.length > 0) {
      return [
        ...first.map((b, i) => ({ ...b, radius: 0, shotIndex: i })),
        ...second.map((b, i) => ({ ...b, radius: 0, shotIndex: i }))
      ];
    }
  }

  rawBoxes.sort((a, b) => (Math.abs(a.y - b.y) > 30 ? a.y - b.y : a.x - b.x));
  return rawBoxes.map((b, i) => ({ ...b, radius: 0, shotIndex: i }));
}

function sanitizeFolderName(raw?: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'all' || trimmed === 'custom') return '';
  if (trimmed.includes('..') || /[\\/:*?"<>|\0]/.test(trimmed)) {
    throw new Error('Invalid folder name');
  }
  return trimmed;
}

function listTemplateFolders(): string[] {
  if (!fs.existsSync(TEMPLATES_DIR)) {
    fs.mkdirSync(TEMPLATES_DIR, { recursive: true });
  }
  return fs
    .readdirSync(TEMPLATES_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort((a, b) => a.localeCompare(b));
}

function resolveTemplateDiskPath(url?: string): string | null {
  if (!url || !url.startsWith('/storage/templates/')) return null;
  const rel = url.slice('/storage/templates/'.length);
  const full = path.resolve(TEMPLATES_DIR, rel);
  const root = path.resolve(TEMPLATES_DIR);
  if (!full.startsWith(root + path.sep)) return null;
  return full;
}

async function detectSlotsFromBuffer(
  buffer: Buffer,
  canvasWidth: number,
  canvasHeight: number,
  duplicateStrip: boolean
): Promise<{ slots: DetectedSlot[]; detectedSlotsCount: number; layoutType: string }> {
  const { data, info } = await sharp(buffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  let slots = detectTransparentSlots(data, info.width, info.height, duplicateStrip);
  const detectedSlotsCount = slots.length;

  if (slots.length === 0) {
    slots = [
      {
        x: Math.round(canvasWidth * 0.05),
        y: Math.round(canvasHeight * 0.05),
        width: Math.round(canvasWidth * 0.9),
        height: Math.round(canvasHeight * 0.9),
        radius: 0,
        shotIndex: 0
      }
    ];
  }

  const uniqueShots = new Set(slots.map((s) => s.shotIndex)).size || 1;
  const layoutType =
    uniqueShots === 1
      ? 'single'
      : duplicateStrip && uniqueShots === 3
      ? 'strip_double_3'
      : 'custom';

  return { slots, detectedSlotsCount, layoutType };
}

// GET /api/templates/folders - List subfolders inside storage/templates
templateRouter.get('/folders', (_req, res, next) => {
  try {
    res.json({ success: true, data: listTemplateFolders() });
  } catch (err) {
    next(err);
  }
});

// POST /api/templates/folders - Create a new template folder (Admin only)
templateRouter.post('/folders', requireAdminAuth, (req, res, next) => {
  try {
    const folder = sanitizeFolderName(req.body?.name);
    if (!folder) {
      res.status(400).json({ success: false, message: 'Valid folder name is required' });
      return;
    }
    const dirPath = path.join(TEMPLATES_DIR, folder);
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
    res.status(201).json({ success: true, data: { name: folder, folders: listTemplateFolders() } });
  } catch (err: any) {
    if (err?.message === 'Invalid folder name') {
      res.status(400).json({ success: false, message: err.message });
      return;
    }
    next(err);
  }
});

// POST /api/templates/sync - Scan PNGs inside template folder(s) and import missing ones (Admin only)
templateRouter.post('/sync', requireAdminAuth, async (req, res, next) => {
  try {
    const requested = sanitizeFolderName(req.body?.folder);
    const duplicateStrip = req.body?.duplicate_strip === true || req.body?.duplicate_strip === 'true';
    const targetFolders = requested ? [requested] : listTemplateFolders();

    const db = getDatabase();
    const now = new Date().toISOString();
    const existsStmt = db.prepare(
      'SELECT id FROM templates WHERE overlay_url = ? OR frame_url = ? OR thumbnail_url = ? LIMIT 1'
    );
    const insertStmt = db.prepare(`
      INSERT INTO templates (
        name_en, name_th, category, thumbnail_url, frame_url, overlay_url,
        bg_color, border_color, layout_type, photo_slots_json, canvas_width, canvas_height,
        is_active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);

    let importedCount = 0;
    let skippedCount = 0;

    for (const folder of targetFolders) {
      const folderDir = path.join(TEMPLATES_DIR, folder);
      if (!fs.existsSync(folderDir)) continue;

      const files = fs
        .readdirSync(folderDir, { withFileTypes: true })
        .filter((f) => f.isFile() && f.name.toLowerCase().endsWith('.png') && !f.name.toLowerCase().startsWith('thumb_'))
        .map((f) => f.name)
        .sort((a, b) => a.localeCompare(b));

      for (const file of files) {
        const publicUrl = `/storage/templates/${folder}/${file}`;
        if (existsStmt.get(publicUrl, publicUrl, publicUrl)) {
          skippedCount++;
          continue;
        }

        const buffer = fs.readFileSync(path.join(folderDir, file));
        const meta = await sharp(buffer).metadata();
        const canvasWidth = meta.width || 682;
        const canvasHeight = meta.height || 1024;
        const { slots, layoutType } = await detectSlotsFromBuffer(
          buffer,
          canvasWidth,
          canvasHeight,
          duplicateStrip
        );

        const baseName = file.replace(/\.png$/i, '');
        insertStmt.run(
          baseName,
          baseName,
          folder,
          publicUrl,
          publicUrl,
          publicUrl,
          '#FFFFFF',
          'transparent',
          layoutType,
          JSON.stringify(slots),
          canvasWidth,
          canvasHeight,
          now,
          now
        );
        importedCount++;
      }
    }

    res.json({ success: true, data: { importedCount, skippedCount } });
  } catch (err: any) {
    if (err?.message === 'Invalid folder name') {
      res.status(400).json({ success: false, message: err.message });
      return;
    }
    next(err);
  }
});

// PUT /api/templates/folder-active - Enable/disable all templates in a folder (Admin only)
templateRouter.put('/folder-active', requireAdminAuth, (req, res, next) => {
  try {
    const rawFolder = typeof req.body?.folder === 'string' ? req.body.folder.trim() : '';
    const category = rawFolder === 'custom' ? 'custom' : sanitizeFolderName(rawFolder);
    if (!category) {
      res.status(400).json({ success: false, message: 'Folder name is required' });
      return;
    }
    const isActive = req.body?.is_active ? 1 : 0;
    const db = getDatabase();
    const info = db
      .prepare('UPDATE templates SET is_active = ?, updated_at = ? WHERE category = ?')
      .run(isActive, new Date().toISOString(), category);
    res.json({ success: true, data: { updated: info.changes } });
  } catch (err: any) {
    if (err?.message === 'Invalid folder name') {
      res.status(400).json({ success: false, message: err.message });
      return;
    }
    next(err);
  }
});

// GET /api/templates - List templates
templateRouter.get('/', (req, res, next) => {
  try {
    const db = getDatabase();
    const { category, activeOnly = 'true' } = req.query;

    let sql = 'SELECT * FROM templates WHERE 1=1';
    const params: any[] = [];

    if (activeOnly === 'true') {
      sql += ' AND is_active = 1';
    }
    if (category) {
      sql += ' AND category = ?';
      params.push(category);
    }

    sql += ' ORDER BY id ASC';

    const templates = db.prepare(sql).all(...params);
    res.json({ success: true, data: templates });
  } catch (err) {
    next(err);
  }
});

// GET /api/templates/:id - Single template details
templateRouter.get('/:id', (req, res, next) => {
  try {
    const db = getDatabase();
    const template = db.prepare('SELECT * FROM templates WHERE id = ?').get(req.params.id);
    if (!template) {
      res.status(404).json({ success: false, message: 'Template not found' });
      return;
    }
    res.json({ success: true, data: template });
  } catch (err) {
    next(err);
  }
});

// POST /api/templates/upload - Upload lossless PNG template with optional orientation & auto slot detection
templateRouter.post('/upload', requireAdminAuth, upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      res.status(400).json({ success: false, message: 'PNG file is required' });
      return;
    }

    const {
      name_en,
      name_th,
      category = 'custom',
      orientation = 'auto', // 'auto' | 'portrait' | 'landscape'
      duplicate_strip = 'false',
      slots_json
    } = req.body;

    if (!name_en) {
      res.status(400).json({ success: false, message: 'name_en is required' });
      return;
    }

    const folder = sanitizeFolderName(category);
    const storedCategory = folder || 'custom';

    const rawBuffer = req.file.buffer;
    const origMeta = await sharp(rawBuffer).metadata();
    const origW = origMeta.width || 682;
    const origH = origMeta.height || 1024;

    // Only transform if requested orientation differs from uploaded file; otherwise write raw bytes untouched
    const needsRotate =
      (orientation === 'landscape' && origW < origH) ||
      (orientation === 'portrait' && origW > origH);

    const finalBuffer = needsRotate
      ? await sharp(rawBuffer).rotate(-90).png({ compressionLevel: 6 }).toBuffer()
      : rawBuffer;

    const finalMeta = needsRotate ? await sharp(finalBuffer).metadata() : origMeta;
    const canvasWidth = finalMeta.width || origW;
    const canvasHeight = finalMeta.height || origH;

    const targetDir = folder ? path.join(TEMPLATES_DIR, folder) : TEMPLATES_DIR;
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    const filename = `tpl_${Date.now()}.png`;
    const filePath = path.join(targetDir, filename);
    fs.writeFileSync(filePath, finalBuffer);

    const isDupStrip = duplicate_strip === 'true' || duplicate_strip === true;
    let slots: DetectedSlot[] = [];
    let detectedSlotsCount = 0;
    let layoutType = 'custom';

    if (slots_json && typeof slots_json === 'string' && slots_json.trim()) {
      slots = JSON.parse(slots_json);
      detectedSlotsCount = slots.length;
      const uniqueShots = new Set(slots.map((s) => s.shotIndex)).size || 1;
      layoutType = uniqueShots === 1 ? 'single' : isDupStrip && uniqueShots === 3 ? 'strip_double_3' : 'custom';
    } else {
      const detected = await detectSlotsFromBuffer(finalBuffer, canvasWidth, canvasHeight, isDupStrip);
      slots = detected.slots;
      detectedSlotsCount = detected.detectedSlotsCount;
      layoutType = detected.layoutType;
    }

    const publicUrl = folder
      ? `/storage/templates/${folder}/${filename}`
      : `/storage/templates/${filename}`;
    const db = getDatabase();
    const now = new Date().toISOString();

    const insertRes = db.prepare(`
      INSERT INTO templates (
        name_en, name_th, category, thumbnail_url, frame_url, overlay_url,
        bg_color, border_color, layout_type, photo_slots_json, canvas_width, canvas_height,
        is_active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(
      name_en,
      name_th || name_en,
      storedCategory,
      publicUrl,
      publicUrl,
      publicUrl,
      '#FFFFFF',
      'transparent',
      layoutType,
      JSON.stringify(slots),
      canvasWidth,
      canvasHeight,
      now,
      now
    );

    const newTemplate = db.prepare('SELECT * FROM templates WHERE id = ?').get(insertRes.lastInsertRowid);
    res.status(201).json({
      success: true,
      data: { template: newTemplate, detectedSlotsCount }
    });
  } catch (err: any) {
    if (err?.message === 'Invalid folder name') {
      res.status(400).json({ success: false, message: err.message });
      return;
    }
    next(err);
  }
});

// POST /api/templates - Create template metadata directly (Admin only)
templateRouter.post('/', requireAdminAuth, (req, res, next) => {
  try {
    const {
      name_en,
      name_th,
      category,
      thumbnail_url = '/storage/templates/thumb_minimal.svg',
      frame_url = '',
      overlay_url = '',
      bg_color = '#FAF9F6',
      border_color = '#E8E3D9',
      layout_type = 'strip_4_vertical',
      photo_slots_json,
      canvas_width = 682,
      canvas_height = 1024,
      is_active = 1
    } = req.body;

    if (!name_en || !category || !photo_slots_json) {
      res.status(400).json({ success: false, message: 'name_en, category, and photo_slots_json are required' });
      return;
    }

    const db = getDatabase();
    const now = new Date().toISOString();

    const insertRes = db.prepare(`
      INSERT INTO templates (
        name_en, name_th, category, thumbnail_url, frame_url, overlay_url,
        bg_color, border_color, layout_type, photo_slots_json, canvas_width, canvas_height,
        is_active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      name_en,
      name_th || name_en,
      category,
      thumbnail_url,
      frame_url,
      overlay_url,
      bg_color,
      border_color,
      layout_type,
      photo_slots_json,
      canvas_width,
      canvas_height,
      is_active,
      now,
      now
    );

    const newTemplate = db.prepare('SELECT * FROM templates WHERE id = ?').get(insertRes.lastInsertRowid);
    res.status(201).json({ success: true, data: newTemplate });
  } catch (err) {
    next(err);
  }
});

// PUT /api/templates/:id - Update template (Admin only)
templateRouter.put('/:id', requireAdminAuth, (req, res, next) => {
  try {
    const db = getDatabase();
    const template = db.prepare('SELECT * FROM templates WHERE id = ?').get(req.params.id) as any;
    if (!template) {
      res.status(404).json({ success: false, message: 'Template not found' });
      return;
    }

    const {
      name_en,
      name_th,
      category,
      thumbnail_url,
      overlay_url,
      bg_color,
      border_color,
      layout_type,
      photo_slots_json,
      canvas_width,
      canvas_height,
      is_active
    } = req.body;

    const now = new Date().toISOString();
    const updates: string[] = ['updated_at = ?'];
    const params: any[] = [now];

    let nextThumbUrl = thumbnail_url;
    let nextOverlayUrl = overlay_url;
    let nextFrameUrl: string | undefined;

    if (category !== undefined) {
      const targetFolder = sanitizeFolderName(category);
      const nextCategory = targetFolder || 'custom';
      updates.push('category = ?');
      params.push(nextCategory);

      // Move local file to match the target folder when folder changes
      if (nextCategory !== template.category) {
        const srcUrl = template.overlay_url || template.thumbnail_url;
        const srcDisk = resolveTemplateDiskPath(srcUrl);
        if (srcDisk && fs.existsSync(srcDisk)) {
          const destDir = targetFolder ? path.join(TEMPLATES_DIR, targetFolder) : TEMPLATES_DIR;
          if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });
          const baseName = path.basename(srcDisk);
          const destDisk = path.join(destDir, baseName);
          if (srcDisk !== destDisk) {
            fs.renameSync(srcDisk, destDisk);
            const movedUrl = targetFolder
              ? `/storage/templates/${targetFolder}/${baseName}`
              : `/storage/templates/${baseName}`;
            if (template.thumbnail_url === srcUrl) nextThumbUrl = movedUrl;
            if (template.overlay_url === srcUrl) nextOverlayUrl = movedUrl;
            if (template.frame_url === srcUrl) nextFrameUrl = movedUrl;
          }
        }
      }
    }

    if (name_en !== undefined) { updates.push('name_en = ?'); params.push(name_en); }
    if (name_th !== undefined) { updates.push('name_th = ?'); params.push(name_th); }
    if (nextThumbUrl !== undefined) { updates.push('thumbnail_url = ?'); params.push(nextThumbUrl); }
    if (nextFrameUrl !== undefined) { updates.push('frame_url = ?'); params.push(nextFrameUrl); }
    if (nextOverlayUrl !== undefined) { updates.push('overlay_url = ?'); params.push(nextOverlayUrl); }
    if (bg_color !== undefined) { updates.push('bg_color = ?'); params.push(bg_color); }
    if (border_color !== undefined) { updates.push('border_color = ?'); params.push(border_color); }
    if (layout_type !== undefined) { updates.push('layout_type = ?'); params.push(layout_type); }
    if (photo_slots_json !== undefined) { updates.push('photo_slots_json = ?'); params.push(photo_slots_json); }
    if (canvas_width !== undefined) { updates.push('canvas_width = ?'); params.push(canvas_width); }
    if (canvas_height !== undefined) { updates.push('canvas_height = ?'); params.push(canvas_height); }
    if (is_active !== undefined) { updates.push('is_active = ?'); params.push(is_active ? 1 : 0); }

    params.push(req.params.id);
    db.prepare(`UPDATE templates SET ${updates.join(', ')} WHERE id = ?`).run(...params);

    const updated = db.prepare('SELECT * FROM templates WHERE id = ?').get(req.params.id);
    res.json({ success: true, data: updated });
  } catch (err: any) {
    if (err?.message === 'Invalid folder name') {
      res.status(400).json({ success: false, message: err.message });
      return;
    }
    next(err);
  }
});

// DELETE /api/templates/:id - Delete template and uploaded PNG file (Admin only)
templateRouter.delete('/:id', requireAdminAuth, (req, res, next) => {
  try {
    const db = getDatabase();
    const existing = db.prepare('SELECT thumbnail_url, overlay_url FROM templates WHERE id = ?').get(req.params.id) as
      | { thumbnail_url?: string; overlay_url?: string }
      | undefined;

    db.prepare('DELETE FROM templates WHERE id = ?').run(req.params.id);

    // Safely delete uploaded tpl_*.png files if not referenced by another row
    const candidateUrls = new Set([existing?.thumbnail_url, existing?.overlay_url].filter(Boolean) as string[]);
    for (const url of candidateUrls) {
      const base = path.basename(url);
      if (!base.startsWith('tpl_')) continue;

      const stillUsed = db
        .prepare('SELECT COUNT(*) as c FROM templates WHERE thumbnail_url = ? OR overlay_url = ?')
        .get(url, url) as { c: number };
      if (stillUsed.c > 0) continue;

      const diskPath = resolveTemplateDiskPath(url);
      if (diskPath && fs.existsSync(diskPath)) {
        try {
          fs.unlinkSync(diskPath);
        } catch {
          // ignore cleanup error
        }
      }
    }

    res.json({ success: true, message: 'Template deleted successfully' });
  } catch (err) {
    next(err);
  }
});
