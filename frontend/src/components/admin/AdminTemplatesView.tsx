import React, { useState, useEffect, useMemo } from 'react';
import { Plus, Edit2, Trash2, CheckCircle2, XCircle, Upload, FolderPlus, RefreshCw, Folder } from 'lucide-react';
import { api } from '../../services/api';
import { queueBridge } from '../../services/queueBridge';
import { useLanguage } from '../../context/LanguageContext';
import type { Template } from '../../types';
import { TouchButton } from '../common/TouchButton';

type UploadOrientation = 'auto' | 'portrait' | 'landscape';

export const AdminTemplatesView: React.FC = () => {
  const { t, language } = useLanguage();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [filterFolder, setFilterFolder] = useState<string>('all');
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const imageUrlToBase64 = (url: string): Promise<string | undefined> =>
    new Promise((resolve) => {
      if (!url) return resolve(undefined);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const maxSide = 800;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(undefined);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => resolve(undefined);
      img.src = url;
    });

  const handleSyncToQueueSystem = async () => {
    if (syncingQueue) return;
    setSyncingQueue(true);
    setSyncMessage(null);
    try {
      const { settings } = await api.getSettings();
      const url = String(settings?.queue_apps_script_url || '').trim();
      const adminPin = String(settings?.queue_admin_pin || '').trim();
      if (!url || !adminPin) {
        alert('กรุณากรอก Apps Script Web App URL และ Admin PIN ในหน้า System Settings ก่อนซิงค์');
        return;
      }

      const payload = await Promise.all(
        templates.map(async (tpl, idx) => {
          const imgSrc = tpl.thumbnail_url || tpl.overlay_url || '';
          const imageBase64 = await imageUrlToBase64(imgSrc);
          return {
            templateId: tpl.id,
            codeName: (tpl.name_th || tpl.name_en || String(tpl.id)).trim(),
            layoutType: tpl.layout_type || 'strip_double_3',
            isActive: Boolean(tpl.is_active),
            displayOrder: idx + 1,
            imageFile: imgSrc,
            imageBase64
          };
        })
      );

      await queueBridge.syncTemplates(url, adminPin, payload);
      setSyncMessage(`ซิงค์เทมเพลต ${payload.length} รายการ (พร้อมรูป) ไประบบจองคิวเรียบร้อย!`);
    } catch (err: any) {
      alert(err?.message || 'ซิงค์ไประบบจองคิวไม่สำเร็จ');
    } finally {
      setSyncingQueue(false);
    }
  };
  const [loading, setLoading] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<Partial<Template> | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  // PNG Upload State
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [orientation, setOrientation] = useState<UploadOrientation>('auto');
  const [duplicateStrip, setDuplicateStrip] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchTemplates = () => {
    setLoading(true);
    Promise.all([
      api.getTemplates(undefined, false),
      api.getTemplateFolders().catch(() => [] as string[])
    ])
      .then(([tpls, dirs]) => {
        setTemplates(tpls);
        setFolders(dirs);
      })
      .catch(console.warn)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchTemplates();
  }, []);

  const folderOptions = useMemo(() => {
    const set = new Set<string>(folders);
    for (const tpl of templates) {
      if (tpl.category) set.add(tpl.category);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [folders, templates]);

  const displayedTemplates = useMemo(() => {
    if (filterFolder === 'all') return templates;
    return templates.filter((tpl) => tpl.category === filterFolder);
  }, [templates, filterFolder]);

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    try {
      const res = await api.createTemplateFolder(trimmed);
      setFolders(res.folders);
      setFilterFolder(res.name);
      setNewFolderName('');
      setShowNewFolder(false);
    } catch (err: any) {
      alert(err?.message || 'Failed to create folder');
    }
  };

  const handleSyncFolders = async () => {
    setSyncing(true);
    setSyncMessage(null);
    try {
      const target = filterFolder !== 'all' && filterFolder !== 'custom' ? filterFolder : undefined;
      const res = await api.syncTemplatesFromFolder(target);
      setSyncMessage(
        t.tplSyncResult
          .replace('{imported}', String(res.importedCount))
          .replace('{skipped}', String(res.skippedCount))
      );
      fetchTemplates();
    } catch (err: any) {
      alert(err?.message || 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  const handleToggleFolderActive = async (active: boolean) => {
    if (filterFolder === 'all') return;
    try {
      await api.setFolderActive(filterFolder, active);
      fetchTemplates();
    } catch (err: any) {
      alert(err?.message || 'Update folder failed');
    }
  };

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const closeModal = () => {
    setEditingTemplate(null);
    setIsCreating(false);
    setSelectedFile(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl('');
    setOrientation('auto');
    setDuplicateStrip(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));

    // Pre-fill name from filename if still default
    const baseName = file.name.replace(/\.png$/i, '');
    setEditingTemplate((prev) =>
      prev && !prev.name_en ? { ...prev, name_en: baseName, name_th: baseName } : prev
    );
  };

  const handleToggleActive = async (tpl: Template) => {
    try {
      await api.updateTemplate(tpl.id, { is_active: tpl.is_active ? 0 : 1 });
      fetchTemplates();
    } catch (err: any) {
      alert(err?.message || 'Toggle failed');
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm(t.tplDeleteConfirm)) return;
    try {
      await api.deleteTemplate(id);
      fetchTemplates();
    } catch (err: any) {
      alert(err?.message || 'Delete failed');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTemplate) return;

    setIsSubmitting(true);
    try {
      if (isCreating) {
        if (!selectedFile) {
          alert(t.tplPngRequired);
          setIsSubmitting(false);
          return;
        }
        const formData = new FormData();
        formData.append('file', selectedFile);
        formData.append('name_en', editingTemplate.name_en || selectedFile.name.replace(/\.png$/i, ''));
        formData.append('name_th', editingTemplate.name_th || editingTemplate.name_en || '');
        formData.append('category', editingTemplate.category || 'custom');
        formData.append('orientation', orientation);
        formData.append('duplicate_strip', String(duplicateStrip));

        await api.uploadTemplate(formData);
      } else if (editingTemplate.id) {
        await api.updateTemplate(editingTemplate.id, {
          name_en: editingTemplate.name_en,
          name_th: editingTemplate.name_th,
          category: editingTemplate.category
        });
      }
      closeModal();
      fetchTemplates();
    } catch (err: any) {
      alert(err?.message || 'Save failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const parseSlotCount = (jsonStr: string) => {
    try {
      const arr = JSON.parse(jsonStr);
      return Array.isArray(arr) ? arr.length : 0;
    } catch {
      return 0;
    }
  };

  return (
    <div className="flex flex-col gap-5 p-6 overflow-y-auto h-full">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black text-neutral-900 tracking-tight">
            {t.tplManageTitle}
          </h2>
          <p className="text-xs text-neutral-500 font-semibold mt-1">
            {t.tplManageSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <TouchButton
            variant="secondary"
            size="sm"
            onClick={() => setShowNewFolder((v) => !v)}
            icon={<FolderPlus className="w-4 h-4" />}
          >
            {t.tplNewFolderBtn}
          </TouchButton>

          <TouchButton
            variant="secondary"
            size="sm"
            onClick={handleSyncFolders}
            disabled={syncing}
            icon={<RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />}
          >
            {syncing ? t.tplSyncing : t.tplSyncFolderBtn}
          </TouchButton>

          <TouchButton
            variant="secondary"
            size="sm"
            onClick={handleSyncToQueueSystem}
            disabled={syncingQueue}
            icon={<Upload className={`w-4 h-4 ${syncingQueue ? 'animate-pulse' : ''}`} />}
          >
            {syncingQueue ? 'กำลังซิงค์...' : 'ซิงค์ไประบบจองคิว'}
          </TouchButton>

          <TouchButton
            variant="primary"
            size="sm"
            onClick={() => {
              setIsCreating(true);
              setEditingTemplate({
                name_en: '',
                name_th: '',
                category: filterFolder !== 'all' ? filterFolder : (folders[0] || 'custom'),
                is_active: 1
              });
            }}
            icon={<Plus className="w-4 h-4" />}
          >
            {t.tplAddUploadBtn}
          </TouchButton>
        </div>
      </div>

      {/* Folder Filter Bar & Optional New Folder Input */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-neutral-200">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-neutral-700">
            <Folder className="w-4 h-4 text-ischool-600" />
            <span>{t.tplFolderFilterLabel}:</span>
          </div>
          <select
            value={filterFolder}
            onChange={(e) => setFilterFolder(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-neutral-300 text-xs font-bold bg-white text-neutral-800 focus:outline-none focus:border-ischool-600 cursor-pointer"
          >
            <option value="all">{t.catAll}</option>
            {folderOptions.map((folder) => (
              <option key={folder} value={folder}>
                {folder === 'custom' ? t.tplRootFolderOption : folder}
              </option>
            ))}
          </select>

          {filterFolder !== 'all' && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleToggleFolderActive(true)}
                className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold cursor-pointer"
              >
                {t.tplEnableFolderBtn}
              </button>
              <button
                type="button"
                onClick={() => handleToggleFolderActive(false)}
                className="px-3 py-1.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-700 text-xs font-bold cursor-pointer"
              >
                {t.tplDisableFolderBtn}
              </button>
            </div>
          )}
        </div>

        {syncMessage && (
          <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-200">
            {syncMessage}
          </span>
        )}
      </div>

      {showNewFolder && (
        <form
          onSubmit={handleCreateFolder}
          className="flex flex-wrap items-center gap-2 bg-ischool-50 p-3 rounded-2xl border border-ischool-200 animate-pop"
        >
          <input
            type="text"
            required
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder={t.tplNewFolderPlaceholder}
            className="flex-1 min-w-[200px] px-3.5 py-2 rounded-xl border border-neutral-300 text-xs font-bold bg-white focus:outline-none focus:border-ischool-600"
          />
          <TouchButton type="submit" variant="primary" size="sm">
            {t.tplCreateFolderConfirm}
          </TouchButton>
          <button
            type="button"
            onClick={() => { setShowNewFolder(false); setNewFolderName(''); }}
            className="px-3 py-2 rounded-xl text-xs font-bold text-neutral-600 hover:bg-white cursor-pointer"
          >
            {t.cancel}
          </button>
        </form>
      )}

      {/* Upload / Edit Modal */}
      {editingTemplate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="paper-card bg-white rounded-3xl p-6 max-w-lg w-full border-2 border-neutral-200 animate-pop max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-black text-neutral-900 mb-4">
              {isCreating
                ? t.tplUploadModalTitle
                : t.tplEditModalTitle.replace('{id}', String(editingTemplate.id))}
            </h3>

            <form onSubmit={handleSave} className="flex flex-col gap-4 text-xs font-bold text-neutral-700">
              {isCreating && (
                <div>
                  <label className="block text-xs text-neutral-600 mb-1.5">
                    {t.tplPngFileLabel}
                  </label>
                  <label className="flex flex-col items-center justify-center gap-2 p-4 rounded-2xl border-2 border-dashed border-neutral-300 hover:border-ischool-500 bg-neutral-50 cursor-pointer transition-colors">
                    {previewUrl ? (
                      <img
                        src={previewUrl}
                        alt={selectedFile?.name || 'PNG Preview'}
                        className="max-h-44 object-contain rounded-xl"
                      />
                    ) : (
                      <Upload className="w-7 h-7 text-ischool-600" />
                    )}
                    <span className="text-xs font-bold text-neutral-600 truncate max-w-full">
                      {selectedFile ? selectedFile.name : t.tplPngRequired}
                    </span>
                    <input
                      type="file"
                      accept="image/png,.png"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-neutral-600 mb-1">
                    {t.tplNameEnLabel}
                  </label>
                  <input
                    type="text"
                    required
                    value={editingTemplate.name_en || ''}
                    onChange={(e) => setEditingTemplate({ ...editingTemplate, name_en: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-300 font-semibold focus:outline-none focus:border-ischool-600"
                  />
                </div>

                <div>
                  <label className="block text-xs text-neutral-600 mb-1">
                    {t.tplNameThLabel}
                  </label>
                  <input
                    type="text"
                    required
                    value={editingTemplate.name_th || ''}
                    onChange={(e) => setEditingTemplate({ ...editingTemplate, name_th: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-300 font-semibold focus:outline-none focus:border-ischool-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-neutral-600 mb-1">
                    {t.tplCategoryLabel}
                  </label>
                  <select
                    value={editingTemplate.category || 'custom'}
                    onChange={(e) => setEditingTemplate({ ...editingTemplate, category: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl border border-neutral-300 font-semibold bg-white focus:outline-none"
                  >
                    <option value="custom">{t.tplRootFolderOption}</option>
                    {folders.map((folder) => (
                      <option key={folder} value={folder}>
                        {folder}
                      </option>
                    ))}
                  </select>
                </div>

                {isCreating && (
                  <div>
                    <label className="block text-xs text-neutral-600 mb-1">
                      {t.tplOrientationLabel}
                    </label>
                    <select
                      value={orientation}
                      onChange={(e) => setOrientation(e.target.value as UploadOrientation)}
                      className="w-full px-3 py-2.5 rounded-xl border border-neutral-300 font-semibold bg-white focus:outline-none"
                    >
                      <option value="auto">{t.tplOrientationAuto}</option>
                      <option value="portrait">{t.tplOrientationPortrait}</option>
                      <option value="landscape">{t.tplOrientationLandscape}</option>
                    </select>
                  </div>
                )}
              </div>

              {isCreating && (
                <label className="flex items-center gap-2.5 p-3 rounded-xl bg-ischool-50 border border-ischool-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={duplicateStrip}
                    onChange={(e) => setDuplicateStrip(e.target.checked)}
                    className="w-4 h-4 accent-ischool-600"
                  />
                  <span className="text-xs font-bold text-neutral-800">
                    {t.tplDuplicateStripLabel}
                  </span>
                </label>
              )}

              <div className="flex items-center justify-end gap-3 mt-2">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2.5 rounded-xl text-neutral-600 hover:bg-neutral-100 font-bold cursor-pointer"
                >
                  {t.cancel}
                </button>
                <TouchButton type="submit" variant="primary" size="sm" disabled={isSubmitting}>
                  {isSubmitting ? t.tplUploading : t.tplSaveBtn}
                </TouchButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Templates Grid */}
      {loading && templates.length === 0 ? (
        <div className="text-sm font-bold text-neutral-500">{t.loading}</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 pb-6">
          {displayedTemplates.map((tpl) => {
            const isLandscape = tpl.canvas_width > tpl.canvas_height;
            const slotCount = parseSlotCount(tpl.photo_slots_json);

            return (
              <div
                key={tpl.id}
                className={`paper-card bg-white rounded-3xl p-5 border-2 transition-colors flex flex-col justify-between ${
                  tpl.is_active ? 'border-neutral-200' : 'border-neutral-200 opacity-60'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                        {tpl.category === 'custom' ? t.tplRootFolderOption : tpl.category}
                      </span>
                      <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-ischool-50 text-ischool-700 border border-ischool-200">
                        {isLandscape ? t.tplOrientationBadgeLandscape : t.tplOrientationBadgePortrait}
                      </span>
                      <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-neutral-100 text-neutral-600">
                        {t.tplSlotsCount.replace('{count}', String(slotCount))}
                      </span>
                    </div>

                    <button
                      onClick={() => handleToggleActive(tpl)}
                      className={`flex items-center gap-1 text-xs font-bold cursor-pointer ${
                        tpl.is_active ? 'text-emerald-600' : 'text-neutral-400'
                      }`}
                    >
                      {tpl.is_active ? (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          <span>{t.tplActive}</span>
                        </>
                      ) : (
                        <>
                          <XCircle className="w-4 h-4" />
                          <span>{t.tplDisabled}</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Real Template Thumbnail Image */}
                  <div className="w-full h-56 rounded-2xl mb-3 flex items-center justify-center p-2 border border-neutral-200 bg-neutral-50 overflow-hidden">
                    <img
                      src={tpl.thumbnail_url}
                      alt={language === 'th' ? tpl.name_th : tpl.name_en}
                      className="w-full h-full object-contain"
                    />
                  </div>

                  <h4 className="text-base font-black text-neutral-900">
                    {language === 'th' ? tpl.name_th : tpl.name_en}
                  </h4>
                  <p className="text-xs font-semibold text-neutral-500">
                    {language === 'th' ? tpl.name_en : tpl.name_th}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-4 mt-3 border-t border-neutral-200">
                  <span className="text-xs font-semibold text-neutral-500">
                    {tpl.canvas_width}×{tpl.canvas_height} px
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => { setIsCreating(false); setEditingTemplate(tpl); }}
                      aria-label={t.tplEditModalTitle.replace('{id}', String(tpl.id))}
                      className="p-2.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-700 cursor-pointer"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(tpl.id)}
                      aria-label={t.tplDeleteConfirm}
                      className="p-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
