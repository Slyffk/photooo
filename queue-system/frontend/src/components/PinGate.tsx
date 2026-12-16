import React, { useState } from 'react';
import { Lock, Settings, Check, AlertCircle } from 'lucide-react';
import { locales, translateError, type Lang } from '../locales';
import { getAppsScriptUrl, queueApi, setAppsScriptUrl } from '../services/queueApi';
import type { EventItem, PricingConfig, StaffRole, TemplateOption } from '../types';

interface PinGateProps {
  lang: Lang;
  onAuthenticated: (data: {
    pin: string;
    role: StaffRole;
    activeEvent?: EventItem;
    events?: EventItem[];
    pricing: PricingConfig;
    templates: TemplateOption[];
  }) => void;
}

export const PinGate: React.FC<PinGateProps> = ({ lang, onAuthenticated }) => {
  const t = locales[lang];
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showUrlConfig, setShowUrlConfig] = useState(() => !getAppsScriptUrl());
  const [scriptUrl, setScriptUrl] = useState(() => getAppsScriptUrl());
  const [urlSavedToast, setUrlSavedToast] = useState(false);

  const handleSaveUrl = () => {
    setAppsScriptUrl(scriptUrl);
    setUrlSavedToast(true);
    setError('');
    window.setTimeout(() => setUrlSavedToast(false), 2000);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!getAppsScriptUrl()) {
      setShowUrlConfig(true);
      setError(t.apiMissingError);
      return;
    }

    const cleanPin = pin.trim();
    if (!cleanPin) return;

    setLoading(true);
    setError('');
    try {
      const res = await queueApi.verifyPin(cleanPin);
      onAuthenticated({
        pin: cleanPin,
        role: res.role,
        activeEvent: res.activeEvent,
        events: res.events,
        pricing: res.pricing,
        templates: res.templates
      });
    } catch (err: any) {
      const code = err?.message || 'network_error';
      setError(code === 'api_url_missing' ? t.apiMissingError : translateError(lang, code));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex-1 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl border border-orange-200 shadow-sm p-6 sm:p-8">
        <div className="w-14 h-14 rounded-2xl bg-brand-600 text-white flex items-center justify-center mx-auto mb-4">
          <Lock className="w-7 h-7" />
        </div>

        <h1 className="text-2xl font-extrabold text-center text-slate-900">{t.pinTitle}</h1>
        <p className="text-sm text-slate-500 text-center mt-1 mb-6">{t.pinHint}</p>

        {error && (
          <div className="mb-4 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="password"
            inputMode="numeric"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder={t.pinPlaceholder}
            className="w-full min-h-[48px] px-4 rounded-2xl border border-slate-300 text-base font-bold text-center tracking-widest focus:outline-none focus:ring-2 focus:ring-brand-500"
            autoFocus
          />

          <button
            type="submit"
            disabled={loading || !pin.trim()}
            className="w-full min-h-[48px] rounded-2xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-base disabled:opacity-50 active:scale-[0.99] transition"
          >
            {loading ? t.signingIn : t.pinSubmit}
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setShowUrlConfig((v) => !v)}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 text-xs font-bold text-slate-500 hover:text-slate-800"
          >
            <Settings className="w-4 h-4" />
            <span>{t.apiConfigToggle}</span>
          </button>

          {showUrlConfig && (
            <div className="mt-3 p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <label className="block text-xs font-bold text-slate-700">{t.apiConfigLabel}</label>
              <input
                type="url"
                value={scriptUrl}
                onChange={(e) => setScriptUrl(e.target.value)}
                placeholder={t.apiConfigPlaceholder}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-base sm:text-sm bg-white"
              />
              <button
                type="button"
                onClick={handleSaveUrl}
                className="w-full min-h-[44px] rounded-xl bg-slate-900 text-white text-sm font-bold flex items-center justify-center gap-1.5"
              >
                {urlSavedToast && <Check className="w-4 h-4 text-emerald-400" />}
                <span>{urlSavedToast ? t.apiConfigSaved : t.apiConfigSave}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
