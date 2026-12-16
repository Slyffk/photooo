import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Coins,
  Edit3,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Plus,
  Save,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import { locales, translateError, type Lang } from '../locales';
import { prepareTemplateImage, queueApi } from '../services/queueApi';
import type { PricingConfig, TemplateOption } from '../types';

interface AdminViewProps {
  lang: Lang;
  pin: string;
  pricing: PricingConfig;
  templates: TemplateOption[];
  onPricingUpdated: (pricing: PricingConfig) => void;
  onTemplatesUpdated: (templates: TemplateOption[]) => void;
}

const LAYOUT_OPTIONS = ['strip_double_3', 'strip_4_vertical', 'single', 'collage', 'group', 'custom'];

export const AdminView: React.FC<AdminViewProps> = ({
  lang,
  pin,
  pricing,
  templates,
  onPricingUpdated,
  onTemplatesUpdated
}) => {
  const t = locales[lang];
  const [activeTab, setActiveTab] = useState<'pricing' | 'templates'>('pricing');

  const [firstSheetPrice, setFirstSheetPrice] = useState(String(pricing.firstSheetPrice));
  const [extraSheetPrice, setExtraSheetPrice] = useState(String(pricing.extraSheetPrice));
  const [followDiscount, setFollowDiscount] = useState(String(pricing.followDiscount));

  useEffect(() => {
    setFirstSheetPrice(String(pricing.firstSheetPrice));
    setExtraSheetPrice(String(pricing.extraSheetPrice));
    setFollowDiscount(String(pricing.followDiscount));
  }, [pricing]);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | undefined>(undefined);
  const [codeName, setCodeName] = useState('');
  const [layoutType, setLayoutType] = useState('strip_double_3');
  const [displayOrder, setDisplayOrder] = useState('1');
  const [imageFile, setImageFile] = useState('');
  const [imageBase64, setImageBase64] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [preparingImg, setPreparingImg] = useState(false);

  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3500);
  };

  const handleSavePricing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await queueApi.updatePricing(pin, {
        firstSheetPrice: Number(firstSheetPrice),
        extraSheetPrice: Number(extraSheetPrice),
        followDiscount: Number(followDiscount)
      });
      onPricingUpdated(res.pricing);
      showToast(t.pricingSavedToast);
    } catch (err: any) {
      setError(translateError(lang, err?.message || 'network_error'));
    } finally {
      setBusy(false);
    }
  };

  const openCreateForm = () => {
    const maxOrder = templates.reduce((m, item) => Math.max(m, item.displayOrder), 0);
    setEditingId(undefined);
    setCodeName('');
    setLayoutType('strip_double_3');
    setDisplayOrder(String(maxOrder + 1));
    setImageFile('');
    setImageBase64('');
    setIsActive(true);
    setError('');
    setFormOpen(true);
  };

  const openEditForm = (tpl: TemplateOption) => {
    setEditingId(tpl.templateId);
    setCodeName(tpl.codeName);
    setLayoutType(tpl.layoutType || 'strip_double_3');
    setDisplayOrder(String(tpl.displayOrder));
    setImageFile(tpl.imageFile);
    setImageBase64('');
    setIsActive(tpl.isActive);
    setError('');
    setFormOpen(true);
  };

  const handlePickImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPreparingImg(true);
    setError('');
    try {
      const encoded = await prepareTemplateImage(file);
      setImageBase64(encoded);
    } catch {
      setError(translateError(lang, 'invalid_file'));
    } finally {
      setPreparingImg(false);
      e.target.value = '';
    }
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || preparingImg) return;
    const cleanName = codeName.trim();
    if (!cleanName) {
      setError(translateError(lang, 'invalid_template'));
      return;
    }

    setBusy(true);
    setError('');
    try {
      const res = await queueApi.saveTemplate(pin, {
        templateId: editingId,
        codeName: cleanName,
        imageFile: imageFile.trim() || undefined,
        imageBase64: imageBase64 || undefined,
        layoutType,
        isActive,
        displayOrder: Number(displayOrder) || 1
      });
      onTemplatesUpdated(res.templates);
      setFormOpen(false);
      showToast(t.templateSavedToast);
    } catch (err: any) {
      setError(translateError(lang, err?.message || 'network_error'));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (tpl: TemplateOption) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await queueApi.saveTemplate(pin, {
        templateId: tpl.templateId,
        codeName: tpl.codeName,
        imageFile: tpl.imageFile,
        layoutType: tpl.layoutType,
        isActive: !tpl.isActive,
        displayOrder: tpl.displayOrder
      });
      onTemplatesUpdated(res.templates);
      showToast(t.templateSavedToast);
    } catch (err: any) {
      setError(translateError(lang, err?.message || 'network_error'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTemplate = async (tpl: TemplateOption) => {
    if (busy) return;
    const msg = t.confirmDeleteTemplate.replace('{name}', tpl.codeName);
    if (!window.confirm(msg)) return;
    setBusy(true);
    setError('');
    try {
      const res = await queueApi.deleteTemplate(pin, tpl.templateId);
      onTemplatesUpdated(res.templates);
      showToast(t.templateDeletedToast);
    } catch (err: any) {
      setError(translateError(lang, err?.message || 'network_error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col max-w-5xl w-full mx-auto px-3 sm:px-6 pt-4 pb-10 gap-4">
      {/* Tabs */}
      <div className="grid grid-cols-2 gap-2 bg-white p-1.5 rounded-2xl border border-orange-200">
        <button
          type="button"
          onClick={() => setActiveTab('pricing')}
          className={`min-h-[44px] rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition ${
            activeTab === 'pricing' ? 'bg-brand-600 text-white' : 'text-slate-600'
          }`}
        >
          <Coins className="w-4 h-4" />
          <span>{t.adminTabPricing}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('templates')}
          className={`min-h-[44px] rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition ${
            activeTab === 'templates' ? 'bg-brand-600 text-white' : 'text-slate-600'
          }`}
        >
          <ImageIcon className="w-4 h-4" />
          <span>{t.adminTabTemplates.replace('{count}', String(templates.length))}</span>
        </button>
      </div>

      {toast && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-800 text-sm font-bold flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-bold">
          {error}
        </div>
      )}

      {activeTab === 'pricing' ? (
        <form onSubmit={handleSavePricing} className="bg-white rounded-3xl border border-orange-200/80 p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-extrabold text-slate-800 mb-1.5">
                {t.firstSheetPriceLabel}
              </label>
              <input
                type="number"
                min={0}
                required
                value={firstSheetPrice}
                onChange={(e) => setFirstSheetPrice(e.target.value)}
                className="w-full min-h-[48px] px-4 rounded-2xl border border-slate-300 text-lg font-black focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>

            <div>
              <label className="block text-sm font-extrabold text-slate-800 mb-1.5">
                {t.extraSheetPriceLabel}
              </label>
              <input
                type="number"
                min={0}
                required
                value={extraSheetPrice}
                onChange={(e) => setExtraSheetPrice(e.target.value)}
                className="w-full min-h-[48px] px-4 rounded-2xl border border-slate-300 text-lg font-black focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>

            <div>
              <label className="block text-sm font-extrabold text-slate-800 mb-1.5">
                {t.followDiscountLabel}
              </label>
              <input
                type="number"
                min={0}
                required
                value={followDiscount}
                onChange={(e) => setFollowDiscount(e.target.value)}
                className="w-full min-h-[48px] px-4 rounded-2xl border border-slate-300 text-lg font-black focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="min-h-[48px] px-6 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{t.btnSavePricing}</span>
          </button>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={openCreateForm}
              className="min-h-[44px] px-4 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-extrabold flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>{t.btnAddTemplate}</span>
            </button>
          </div>

          {formOpen && (
            <form
              onSubmit={handleSaveTemplate}
              className="bg-white rounded-3xl border-2 border-brand-300 p-5 space-y-4 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-black text-slate-900">
                  {editingId
                    ? t.templateEditTitle.replace('{name}', codeName || String(editingId))
                    : t.templateCreateTitle}
                </h3>
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="p-2 rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    {t.templateCodeLabel}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    value={codeName}
                    onChange={(e) => setCodeName(e.target.value)}
                    placeholder={t.templateCodePlaceholder}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    {t.templateLayoutLabel}
                  </label>
                  <select
                    value={layoutType}
                    onChange={(e) => setLayoutType(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-bold bg-white"
                  >
                    {LAYOUT_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    {t.templateOrderLabel}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={displayOrder}
                    onChange={(e) => setDisplayOrder(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    {t.templateImageUrlLabel}
                  </label>
                  <input
                    type="text"
                    value={imageFile}
                    onChange={(e) => setImageFile(e.target.value)}
                    placeholder="/templates/tpl_33.png"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-mono"
                  />
                </div>

                <label className="min-h-[44px] px-4 rounded-xl border-2 border-dashed border-brand-300 bg-brand-50 text-brand-800 text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer">
                  <Upload className="w-4 h-4" />
                  <span>
                    {preparingImg
                      ? t.templatePreparingImg
                      : imageBase64
                      ? t.templateUploadedReady
                      : t.templateUploadBtn}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePickImage}
                    disabled={preparingImg}
                    className="hidden"
                  />
                </label>
              </div>

              {(imageBase64 || imageFile) && (
                <div className="flex items-center gap-3">
                  <img
                    src={imageBase64 || imageFile}
                    alt={codeName || 'preview'}
                    className="w-16 h-20 object-contain rounded-xl border border-slate-200 bg-slate-50 p-1"
                  />
                  <label className="flex items-center gap-2 text-sm font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      className="w-4 h-4 accent-brand-600"
                    />
                    <span>{t.templateActiveLabel}</span>
                  </label>
                </div>
              )}

              {!(imageBase64 || imageFile) && (
                <label className="flex items-center gap-2 text-sm font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="w-4 h-4 accent-brand-600"
                  />
                  <span>{t.templateActiveLabel}</span>
                </label>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl bg-slate-100 text-slate-700 text-sm font-bold"
                >
                  {t.btnCancelEdit}
                </button>
                <button
                  type="submit"
                  disabled={busy || preparingImg}
                  className="min-h-[44px] px-5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-extrabold flex items-center gap-2 disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{t.templateSaveBtn}</span>
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {templates.map((tpl) => (
              <div
                key={tpl.templateId}
                className={`rounded-2xl border-2 p-3 flex flex-col gap-2 bg-white ${
                  tpl.isActive ? 'border-slate-200' : 'border-slate-200 opacity-60'
                }`}
              >
                <div className="flex items-center justify-between gap-1 text-xs font-extrabold">
                  <span className="px-2 py-0.5 rounded-lg bg-slate-900 text-white">
                    #{tpl.codeName}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-lg ${
                      tpl.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {tpl.isActive ? t.templateActiveBadge : t.templateInactiveBadge}
                  </span>
                </div>

                <div className="w-full aspect-[3/4] rounded-xl bg-slate-50 border border-slate-100 overflow-hidden flex items-center justify-center p-1">
                  <img
                    src={tpl.imageFile}
                    alt={tpl.codeName}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>

                <div className="text-[11px] font-bold text-slate-500 truncate">
                  #{tpl.displayOrder} • {tpl.layoutType}
                </div>

                <div className="grid grid-cols-3 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => openEditForm(tpl)}
                    disabled={busy}
                    className="min-h-[38px] rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center hover:bg-brand-100"
                    title={t.btnEditSpecs}
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleActive(tpl)}
                    disabled={busy}
                    className="min-h-[38px] rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center hover:bg-slate-200"
                    title={tpl.isActive ? t.templateInactiveBadge : t.templateActiveBadge}
                  >
                    {tpl.isActive ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteTemplate(tpl)}
                    disabled={busy}
                    className="min-h-[38px] rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center hover:bg-rose-100"
                    title="Delete"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
