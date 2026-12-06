import React, { useState, useEffect, useMemo } from 'react';
import { ArrowLeft, ArrowRight, Check, Printer, Plus, Minus, Folder } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useKiosk } from '../../context/KioskContext';
import { TouchButton } from '../common/TouchButton';
import { api } from '../../services/api';
import { displaySync } from '../../services/displaySync';
import type { Template } from '../../types';

export const TemplateSelectionScreen: React.FC = () => {
  const { t, language } = useLanguage();
  const { confirmTemplate, setScreen, copies, setCopies } = useKiosk();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<string>('all');
  const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      api.getTemplates(undefined, true),
      api.getTemplateFolders().catch(() => [] as string[])
    ])
      .then(([data, dirs]) => {
        setTemplates(data);
        setFolders(dirs);
        if (data.length > 0) {
          setSelectedTemplate(data[0]);
        }
      })
      .catch(console.warn)
      .finally(() => setLoading(false));
  }, []);

  const folderOptions = useMemo(() => {
    const activeCats = new Set(templates.map((tpl) => tpl.category).filter(Boolean));
    const ordered = folders.filter((f) => activeCats.has(f));
    for (const cat of activeCats) {
      if (!ordered.includes(cat)) ordered.push(cat);
    }
    return ordered;
  }, [folders, templates]);

  const visibleTemplates = useMemo(() => {
    if (selectedFolder === 'all') return templates;
    return templates.filter((tpl) => tpl.category === selectedFolder);
  }, [templates, selectedFolder]);

  useEffect(() => {
    if (visibleTemplates.length === 0) {
      setSelectedTemplate(null);
    } else if (!selectedTemplate || !visibleTemplates.some((tpl) => tpl.id === selectedTemplate.id)) {
      setSelectedTemplate(visibleTemplates[0]);
    }
  }, [visibleTemplates, selectedTemplate]);

  // Real-time sync selected template preview to TV Display
  useEffect(() => {
    if (selectedTemplate) {
      displaySync.broadcast({
        screen: 'TEMPLATE_SELECT',
        templateName: language === 'th' ? selectedTemplate.name_th : selectedTemplate.name_en,
        templateThumbnailUrl: selectedTemplate.thumbnail_url,
        templateOverlayUrl: selectedTemplate.overlay_url || selectedTemplate.thumbnail_url,
        templateSlotsJson: selectedTemplate.photo_slots_json,
        canvasWidth: selectedTemplate.canvas_width,
        canvasHeight: selectedTemplate.canvas_height
      });
    }
  }, [selectedTemplate, language]);

  const handleConfirm = () => {
    if (selectedTemplate) {
      confirmTemplate(selectedTemplate);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col px-8 py-5 max-w-6xl mx-auto w-full select-none animate-pop">
      {/* Title & Dynamic Event Folder Dropdown */}
      <div className="flex-shrink-0 text-center mb-3">
        <h2 className="text-4xl font-black text-neutral-900 tracking-tight">
          {t.templateTitle}
        </h2>
        <p className="text-lg text-neutral-600 font-medium mt-1">
          {t.templateSubtitle}
        </p>

        {folderOptions.length > 0 && (
          <div className="mt-3 inline-flex items-center gap-2.5 px-4 py-2 rounded-2xl bg-white border-2 border-neutral-200 paper-card">
            <Folder className="w-4 h-4 text-ischool-600" />
            <label htmlFor="kiosk-folder-select" className="text-xs font-bold text-neutral-700">
              {t.tplFolderFilterLabel}:
            </label>
            <select
              id="kiosk-folder-select"
              value={selectedFolder}
              onChange={(e) => setSelectedFolder(e.target.value)}
              className="text-sm font-black text-neutral-900 bg-transparent focus:outline-none cursor-pointer pr-2"
            >
              <option value="all">{t.catAll}</option>
              {folderOptions.map((folder) => (
                <option key={folder} value={folder}>
                  {folder === 'custom' ? t.tplRootFolderOption : folder}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Scrollable Templates Cards Grid */}
      <div className="flex-1 min-h-0 overflow-y-auto px-1 py-2">
        {!loading && visibleTemplates.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm font-bold text-neutral-500">
            {t.tplEmptyInFolder}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pb-3">
            {visibleTemplates.map((tpl) => {
              const isSelected = selectedTemplate?.id === tpl.id;

              return (
                <button
                  key={tpl.id}
                  onClick={() => setSelectedTemplate(tpl)}
                  className={`paper-card relative flex flex-col items-center p-4 rounded-3xl border-2 transition-colors duration-150 cursor-pointer text-center bg-white active:scale-95 ${
                    isSelected
                      ? 'border-ischool-600 ring-4 ring-ischool-500/20'
                      : 'border-neutral-200 hover:border-neutral-400'
                  }`}
                >
                  {isSelected && (
                    <div className="absolute top-3 right-3 w-8 h-8 rounded-full bg-ischool-600 text-white flex items-center justify-center z-10">
                      <Check className="w-5 h-5 stroke-[3]" />
                    </div>
                  )}

                  {/* Visual Template Image Card */}
                  <div className="w-full h-72 rounded-2xl overflow-hidden bg-neutral-50 mb-3 relative flex items-center justify-center border border-neutral-200">
                    <img
                      src={tpl.thumbnail_url}
                      alt={language === 'th' ? tpl.name_th : tpl.name_en}
                      className="w-full h-full object-contain p-1"
                    />
                  </div>

                  <div className="w-full">
                    <h4 className="text-base font-black text-neutral-900 line-clamp-1">
                      {language === 'th' ? tpl.name_th : tpl.name_en}
                    </h4>
                    <p className="text-xs font-semibold text-neutral-500 mt-0.5">
                      {language === 'th' ? tpl.name_en : tpl.name_th}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Navigation & Print Copies Selector */}
      <div className="flex-shrink-0 flex flex-col sm:flex-row items-center justify-between gap-4 mt-2 pt-3 border-t border-neutral-200">
        <TouchButton
          variant="secondary"
          size="md"
          onClick={() => setScreen('HOME')}
          icon={<ArrowLeft className="w-5 h-5" />}
        >
          {t.back}
        </TouchButton>

        {/* Print Copies Selector (1 - 10 copies) */}
        <div className="paper-card flex items-center gap-3 bg-white px-5 py-2 rounded-2xl border-2 border-neutral-200">
          <div className="flex items-center gap-2 mr-2">
            <Printer className="w-5 h-5 text-ischool-600" />
            <span className="text-xs font-black text-neutral-700">
              {t.copiesLabel}:
            </span>
          </div>

          <button
            onClick={() => setCopies(Math.max(1, copies - 1))}
            disabled={copies <= 1}
            aria-label="Decrease copies"
            className="w-11 h-11 rounded-xl bg-ischool-50 hover:bg-ischool-100 text-ischool-700 flex items-center justify-center font-bold text-lg disabled:opacity-30 cursor-pointer active:scale-95 transition-colors"
          >
            <Minus className="w-5 h-5" />
          </button>

          <span className="w-16 text-center text-xl font-black text-neutral-900">
            {copies} <span className="text-xs font-bold text-neutral-500">{t.copiesUnit}</span>
          </span>

          <button
            onClick={() => setCopies(Math.min(10, copies + 1))}
            disabled={copies >= 10}
            aria-label="Increase copies"
            className="w-11 h-11 rounded-xl bg-ischool-50 hover:bg-ischool-100 text-ischool-700 flex items-center justify-center font-bold text-lg disabled:opacity-30 cursor-pointer active:scale-95 transition-colors"
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>

        <TouchButton
          variant="primary"
          size="lg"
          onClick={handleConfirm}
          disabled={!selectedTemplate}
          icon={<ArrowRight className="w-5 h-5" />}
          className="px-8"
        >
          {t.proceedToCameraWithCopies.replace('{copies}', copies.toString())}
        </TouchButton>
      </div>
    </div>
  );
};
