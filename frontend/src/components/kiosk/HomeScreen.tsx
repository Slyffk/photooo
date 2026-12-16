import React, { useCallback, useEffect, useState } from 'react';
import { Camera, Printer, ArrowRight, CheckCircle2, AlertCircle, Snowflake, Users, XCircle } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import { useKiosk } from '../../context/KioskContext';
import { TouchButton } from '../common/TouchButton';
import { api } from '../../services/api';
import { queueBridge, type RemoteQueueItem } from '../../services/queueBridge';

export const HomeScreen: React.FC = () => {
  const { t } = useLanguage();
  const { theme } = useTheme();
  const { startNewSession, startSessionFromQueue, activeQueue, clearActiveQueue, isLoading } = useKiosk();
  const [cameraReady, setCameraReady] = useState(true);
  const [printerReady, setPrinterReady] = useState(true);
  const [queueCfg, setQueueCfg] = useState<{ url: string; pin: string } | null>(null);
  const [nextQueue, setNextQueue] = useState<RemoteQueueItem | null>(null);
  const [queueBusy, setQueueBusy] = useState(false);

  const fetchNextQueue = useCallback(async (cfg: { url: string; pin: string }) => {
    try {
      const res = await queueBridge.listQueues(cfg.url, cfg.pin);
      const shooting = res.queues.find((q) => q.status === 'shooting');
      const waiting = res.queues.find((q) => q.status === 'waiting');
      setNextQueue(shooting || waiting || null);
    } catch {
      // Keep previous queue state on transient network drop
    }
  }, []);

  useEffect(() => {
    let timer: number | undefined;
    api.getSettings()
      .then((res) => {
        const url = String(res.settings?.queue_apps_script_url || '').trim();
        const pin = String(res.settings?.queue_booth_pin || '').trim();
        if (url && pin) {
          const cfg = { url, pin };
          setQueueCfg(cfg);
          fetchNextQueue(cfg);
          timer = window.setInterval(() => fetchNextQueue(cfg), 10000);
        }
      })
      .catch(() => {});
    return () => {
      if (timer) window.clearInterval(timer);
    };
  }, [fetchNextQueue]);

  const handleCloseQueueWithoutShooting = async () => {
    if (!queueCfg || !nextQueue || queueBusy) return;
    if (!window.confirm(`ยืนยันปิดคิว ${nextQueue.queueNumber} (${nextQueue.customerName}) โดยไม่ถ่ายใช่หรือไม่?`)) {
      return;
    }
    setQueueBusy(true);
    try {
      await queueBridge.updateStatus(queueCfg.url, queueCfg.pin, nextQueue.queueId, 'completed');
      if (activeQueue?.queueId === nextQueue.queueId) {
        clearActiveQueue();
      }
      await fetchNextQueue(queueCfg);
    } catch (err: any) {
      alert(err?.message || 'ไม่สามารถปิดคิวได้');
    } finally {
      setQueueBusy(false);
    }
  };

  useEffect(() => {
    const checkHardware = () => {
      api.getCameraStatus()
        .then((res) => setCameraReady(res.status === 'ready'))
        .catch(() => setCameraReady(false));

      api.getPrinters()
        .then((res) => setPrinterReady(res.printers.length > 0))
        .catch(() => setPrinterReady(false));
    };

    checkHardware();
    const timer = window.setInterval(checkHardware, 15000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="flex-1 flex flex-col items-center justify-between px-8 py-10 max-w-5xl mx-auto w-full select-none">
      {/* Brand Hero */}
      <div className="text-center my-auto flex flex-col items-center animate-pop">
        <div className="relative paper-card bg-white px-8 py-6 rounded-3xl border border-neutral-200 mb-6 flex items-center justify-center">
          {theme === 'christmas' && (
            <>
              <Snowflake className="w-5 h-5 text-sky-400 absolute top-3 left-3" />
              <Snowflake className="w-4 h-4 text-rose-400 absolute bottom-3 right-3" />
            </>
          )}
          <img
            src="/logos/logo_ischool_x_mobilib.png"
            alt={t.homeTitle}
            className="h-28 md:h-36 w-auto object-contain"
          />
        </div>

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

      {/* Queue Integration Card (when configured in Admin Settings) */}
      {queueCfg && nextQueue && (
        <div className="w-full max-w-2xl mb-4 bg-white border-2 border-amber-300 rounded-3xl px-5 py-4 shadow-soft flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="px-3 py-2 rounded-2xl bg-amber-100 text-amber-900 font-black text-lg flex items-center gap-1.5 flex-shrink-0">
              <Users className="w-4 h-4" />
              <span>{nextQueue.queueNumber}</span>
            </div>
            <div className="min-w-0">
              <div className="font-extrabold text-neutral-900 truncate">{nextQueue.customerName}</div>
              <div className="text-xs font-bold text-neutral-500 truncate">
                {(() => {
                  const items = nextQueue.templateItems?.length
                    ? nextQueue.templateItems
                    : [{ templateId: nextQueue.templateId, templateName: nextQueue.templateName, copies: nextQueue.copies }];
                  const idx = activeQueue?.queueId === nextQueue.queueId ? activeQueue.itemIndex : 0;
                  const cur = items[idx] || items[0];
                  return `กรอบ #${cur.templateName} × ${cur.copies} ใบ${items.length > 1 ? ` (กรอบที่ ${idx + 1}/${items.length})` : ''}`;
                })()}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto flex-shrink-0">
            <button
              type="button"
              disabled={isLoading || queueBusy}
              onClick={() => {
                const idx = activeQueue?.queueId === nextQueue.queueId ? activeQueue.itemIndex : 0;
                startSessionFromQueue(nextQueue, idx, queueCfg.url, queueCfg.pin);
              }}
              className="flex-1 sm:flex-initial px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Camera className="w-4 h-4" />
              <span>เริ่มถ่ายคิวนี้</span>
            </button>
            <button
              type="button"
              disabled={isLoading || queueBusy}
              onClick={handleCloseQueueWithoutShooting}
              className="px-3 py-2.5 rounded-2xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-extrabold text-xs flex items-center justify-center gap-1 disabled:opacity-50"
            >
              <XCircle className="w-4 h-4" />
              <span>ปิดคิว (ไม่ถ่าย)</span>
            </button>
          </div>
        </div>
      )}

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
