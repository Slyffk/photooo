import React, { useEffect, useState } from 'react';
import { Camera, Printer, Sparkles, ArrowRight, CheckCircle2, AlertCircle } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useKiosk } from '../../context/KioskContext';
import { TouchButton } from '../common/TouchButton';
import { api } from '../../services/api';

export const HomeScreen: React.FC = () => {
  const { t } = useLanguage();
  const { startNewSession, isLoading } = useKiosk();
  const [cameraReady, setCameraReady] = useState(true);
  const [printerReady, setPrinterReady] = useState(true);

  useEffect(() => {
    // Check hardware readiness
    api.getCameraStatus()
      .then((res) => setCameraReady(res.status === 'ready'))
      .catch(() => setCameraReady(false));

    api.getPrinters()
      .then((res) => setPrinterReady(res.printers.length > 0))
      .catch(() => setPrinterReady(false));
  }, []);

  return (
    <div className="flex-1 flex flex-col items-center justify-between px-8 py-10 max-w-5xl mx-auto w-full select-none">
      {/* Brand Hero */}
      <div className="text-center my-auto flex flex-col items-center animate-pop">
        <div className="paper-card w-24 h-24 rounded-3xl bg-ischool-600 text-white flex items-center justify-center mb-8 relative">
          <Sparkles className="w-12 h-12" />
          <div className="paper-card absolute -bottom-2.5 -right-3 px-3 py-1 rounded-full bg-white text-ischool-700 text-xs font-black border border-neutral-200">
            {t.heroBadge}
          </div>
        </div>

        <h1 className="paper-highlight text-5xl md:text-6xl font-black text-neutral-900 tracking-tight mb-4 px-2">
          {t.homeTitle}
        </h1>

        <p className="text-xl md:text-2xl text-neutral-600 font-medium max-w-2xl leading-relaxed mb-10">
          {t.homeSubtitle}
        </p>

        {/* Large Touch Start Button */}
        <TouchButton
          onClick={startNewSession}
          disabled={isLoading}
          variant="primary"
          size="xl"
          className="w-full max-w-md py-7 text-2xl tracking-wide gap-4 active:scale-95"
          icon={<ArrowRight className="w-8 h-8" />}
        >
          {isLoading ? t.loading : t.start}
        </TouchButton>

        <p className="text-sm font-semibold text-neutral-500 mt-5">
          {t.homeTouchInstruction}
        </p>
      </div>

      {/* System Hardware Readiness Indicator */}
      <div className="paper-card w-full max-w-xl bg-white rounded-2xl p-4 border border-neutral-200 flex items-center justify-around text-sm font-semibold">
        {/* Camera Indicator */}
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-xl ${cameraReady ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
            <Camera className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-neutral-400 uppercase tracking-wider">{t.systemStatusCamera}</div>
            <div className="flex items-center gap-1.5 text-neutral-800 font-bold">
              {cameraReady ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>{t.systemStatusReady}</span>
                </>
              ) : (
                <>
                  <AlertCircle className="w-4 h-4 text-amber-600" />
                  <span>{t.systemStatusOffline}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="h-8 w-px bg-cream-200" />

        {/* Printer Indicator */}
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-xl ${printerReady ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
            <Printer className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-neutral-400 uppercase tracking-wider">{t.systemStatusPrinter}</div>
            <div className="flex items-center gap-1.5 text-neutral-800 font-bold">
              {printerReady ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>{t.systemStatusReady}</span>
                </>
              ) : (
                <>
                  <AlertCircle className="w-4 h-4 text-amber-600" />
                  <span>{t.systemStatusOffline}</span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
