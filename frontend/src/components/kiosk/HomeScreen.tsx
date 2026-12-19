import React, { useCallback, useEffect, useState } from 'react';
import { Camera, Printer, ArrowRight, Users, XCircle } from 'lucide-react';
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
    <div className="flex-1 w-full max-w-7xl mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch select-none overflow-hidden">
      {/* Left 60%: Brand Hero & Hardware Strip */}
      <div className={`${queueCfg && pendingQueues.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'} flex flex-col justify-between gap-6 bg-surface border border-line rounded-xl p-8`}>
        <div className="text-center my-auto flex flex-col items-center">
          <div className="bg-surface px-8 py-6 rounded-xl border border-line mb-6 flex items-center justify-center">
            <img
              src="/logos/logo_ischool_x_mobilib.png"
              alt={t.homeTitle}
              className="h-24 md:h-32 w-auto object-contain"
            />
          </div>

          <p className="text-lg md:text-xl text-neutral-600 font-medium max-w-xl leading-relaxed mb-8">
            {t.homeSubtitle}
          </p>

          {/* Large Touch Start Button */}
          <TouchButton
            onClick={startNewSession}
            disabled={isLoading}
            variant="primary"
            size="xl"
            className="w-full max-w-sm py-5 text-xl tracking-wide gap-3 rounded-xl"
            icon={<ArrowRight className="w-6 h-6" />}
          >
            {isLoading ? t.loading : t.start}
          </TouchButton>

          <p className="text-xs font-semibold text-neutral-500 mt-4">
            {t.homeTouchInstruction}
          </p>
        </div>

        {/* Docked Hardware Strip inside Left Column */}
        <div className="border-t border-line pt-4 flex items-center justify-center gap-8 text-xs font-bold">
          <div className="flex items-center gap-2.5">
            <Camera className={`w-4 h-4 ${cameraReady ? 'text-emerald-700' : 'text-amber-700'}`} />
            <span className="text-neutral-500">{t.systemStatusCamera}:</span>
            <span className={cameraReady ? 'text-emerald-700' : 'text-amber-700'}>
              {cameraReady ? t.systemStatusReady : t.systemStatusOffline}
            </span>
          </div>
          <div className="h-4 w-px bg-line" />
          <div className="flex items-center gap-2.5">
            <Printer className={`w-4 h-4 ${printerReady ? 'text-emerald-700' : 'text-amber-700'}`} />
            <span className="text-neutral-500">{t.systemStatusPrinter}:</span>
            <span className={printerReady ? 'text-emerald-700' : 'text-amber-700'}>
              {printerReady ? t.systemStatusReady : t.systemStatusOffline}
            </span>
          </div>
        </div>
      </div>

      {/* Right 40%: Docked Queue Panel (Zero Overlap) */}
      {queueCfg && pendingQueues.length > 0 && (
        <div className="lg:col-span-5 flex flex-col bg-surface border border-line rounded-xl overflow-hidden max-h-[calc(100vh-120px)]">
          <div className="px-4 py-3 border-b border-line flex items-center justify-between bg-canvas">
            <div className="flex items-center gap-2 font-extrabold text-ink text-sm">
              <Users className="w-4 h-4" />
              <span>คิวรอถ่าย ({pendingQueues.length})</span>
            </div>
            <span className="text-[11px] font-bold text-neutral-500">อัปเดตทุก 10 วิ</span>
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
                  className={`rounded-xl border p-3.5 space-y-2.5 ${
                    q.status === 'shooting'
                      ? 'bg-[#FFF1EC] border-[#E85D2A]'
                      : 'bg-surface border-line'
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
    </div>
  );
};
