import React, { useCallback, useEffect, useState } from 'react';
import { Camera, Printer, ArrowRight, CheckCircle2, AlertCircle, Snowflake, GraduationCap, Sparkles, Users, XCircle } from 'lucide-react';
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
  const [pendingQueues, setPendingQueues] = useState<RemoteQueueItem[]>([]);
  const [queueBusyId, setQueueBusyId] = useState<string | null>(null);

  const fetchPendingQueues = useCallback(async (cfg: { url: string; pin: string }) => {
    try {
      const res = await queueBridge.listQueues(cfg.url, cfg.pin);
      const active = res.queues.filter((q) => q.status === 'shooting' || q.status === 'waiting');
      active.sort((a, b) => (a.status === 'shooting' ? -1 : 1) - (b.status === 'shooting' ? -1 : 1));
      setPendingQueues(active);
    } catch {
      // Keep previous queue state on transient network drop
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    api.getSettings()
      .then((res) => {
        if (cancelled) return;
        const url = String(res.settings?.queue_apps_script_url || '').trim();
        const pin = String(res.settings?.queue_booth_pin || '').trim();
        if (url && pin) {
          const cfg = { url, pin };
          setQueueCfg(cfg);
          fetchPendingQueues(cfg);
          timer = window.setInterval(() => fetchPendingQueues(cfg), 10000);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (timer) window.clearInterval(timer);
    };
  }, [fetchPendingQueues]);

  const handleCloseQueueWithoutShooting = async (q: RemoteQueueItem) => {
    if (!queueCfg || queueBusyId || isLoading) return;
    if (!window.confirm(`ยืนยันปิดคิว ${q.queueNumber} (${q.customerName}) โดยไม่ถ่ายใช่หรือไม่?`)) {
      return;
    }
    setQueueBusyId(q.queueId);
    try {
      await queueBridge.updateStatus(queueCfg.url, queueCfg.pin, q.queueId, 'completed');
      if (activeQueue?.queueId === q.queueId) {
        clearActiveQueue();
      }
      await fetchPendingQueues(queueCfg);
    } catch (err: any) {
      alert(err?.message || 'ไม่สามารถปิดคิวได้');
    } finally {
      setQueueBusyId(null);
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
          {theme === 'graduation' && (
            <>
              <GraduationCap className="w-6 h-6 text-violet-400 absolute top-3 left-3" />
              <Sparkles className="w-5 h-5 text-pink-400 absolute bottom-3 right-3" />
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

      {/* Right-side Floating Queue Overlay (when configured in Admin Settings) */}
      {queueCfg && pendingQueues.length > 0 && (
        <div className="fixed right-4 top-20 bottom-6 w-80 sm:w-96 z-20 flex flex-col bg-white/95 backdrop-blur-md border-2 border-amber-300 rounded-3xl shadow-xl overflow-hidden">
          <div className="px-4 py-3 bg-amber-50 border-b border-amber-200 flex items-center justify-between">
            <div className="flex items-center gap-2 font-black text-amber-900 text-sm">
              <Users className="w-4 h-4" />
              <span>คิวรอถ่าย ({pendingQueues.length})</span>
            </div>
            <span className="text-[11px] font-bold text-amber-700">อัปเดตอัตโนมัติ</span>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {pendingQueues.map((q) => {
              const items = q.templateItems?.length
                ? q.templateItems
                : [{ templateId: q.templateId, templateName: q.templateName, copies: q.copies }];
              const idx = activeQueue?.queueId === q.queueId ? activeQueue.itemIndex : 0;
              const isBusy = isLoading || queueBusyId === q.queueId;

              return (
                <div
                  key={q.queueId}
                  className={`rounded-2xl border p-3 space-y-2 ${
                    q.status === 'shooting'
                      ? 'bg-emerald-50/70 border-emerald-300'
                      : 'bg-white border-neutral-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-2.5 py-1 rounded-xl bg-amber-100 text-amber-900 font-black text-sm flex-shrink-0">
                        {q.queueNumber}
                      </span>
                      <span className="font-extrabold text-neutral-900 text-sm truncate">
                        {q.customerName}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold flex-shrink-0 ${
                        q.status === 'shooting'
                          ? 'bg-emerald-200 text-emerald-900'
                          : 'bg-neutral-100 text-neutral-600'
                      }`}
                    >
                      {q.status === 'shooting' ? 'กำลังถ่าย' : 'รอคิว'}
                    </span>
                  </div>

                  <div className="text-xs font-bold text-neutral-600 space-y-0.5">
                    {items.map((it, i) => (
                      <div key={`${q.queueId}-${i}`} className={i === idx && items.length > 1 ? 'text-emerald-700' : ''}>
                        • กรอบ #{it.templateName} × {it.copies} ใบ
                        {items.length > 1 && i === idx ? ` (รอบที่ ${i + 1}/${items.length})` : ''}
                      </div>
                    ))}
                    {q.notes && (
                      <div className="text-[11px] text-amber-700 font-semibold truncate">
                        หมายเหตุ: {q.notes}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => startSessionFromQueue(q, idx, queueCfg.url, queueCfg.pin)}
                      className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>เริ่มถ่ายคิวนี้</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleCloseQueueWithoutShooting(q)}
                      className="py-2 px-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-extrabold text-xs flex items-center justify-center gap-1 disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>ปิดคิว</span>
                    </button>
                  </div>
                </div>
              );
            })}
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
