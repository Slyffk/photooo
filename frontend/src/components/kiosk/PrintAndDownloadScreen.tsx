import React, { useState, useEffect, useRef } from 'react';
import {
  Printer,
  QrCode,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Smartphone,
  Film,
  RefreshCw
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useKiosk } from '../../context/KioskContext';
import { TouchButton } from '../common/TouchButton';
import { api } from '../../services/api';
import { soundService } from '../../services/audioService';
import { displaySync } from '../../services/displaySync';
import { wsClient } from '../../services/websocket';

export const PrintAndDownloadScreen: React.FC = () => {
  const { t } = useLanguage();
  const { session, finalPhoto, copies, setScreen } = useKiosk();

  // Print state
  const [selectedPrinter, setSelectedPrinter] = useState<string>('');
  const [printStatus, setPrintStatus] = useState<'idle' | 'submitted' | 'printing' | 'completed' | 'failed'>('printing');
  const [printMessage, setPrintMessage] = useState<string>(
    t.printDispatching.replace('{copies}', String(copies))
  );
  const [reprintCooldown, setReprintCooldown] = useState<boolean>(false);

  // QR Download state
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [downloadUrl, setDownloadUrl] = useState<string>('');
  const [qrLoading, setQrLoading] = useState<boolean>(true);

  useEffect(() => {
    if (qrDataUrl) {
      displaySync.broadcast({ qrDataUrl });
    }
  }, [qrDataUrl]);

  // Initialize printers, QR code, sound, and real backend print status tracking
  const activeJobIdRef = useRef<number | null>(finalPhoto?.printJobId ?? null);

  useEffect(() => {
    soundService.playCelebrationChime();
    activeJobIdRef.current = finalPhoto?.printJobId ?? null;

    // 1. Fetch Printers
    api.getPrinters()
      .then((res) => {
        setSelectedPrinter(res.defaultPrinter || res.printers[0]?.name || 'Microsoft Print to PDF');
      })
      .catch(console.warn);

    // 2. Generate QR Code
    if (session) {
      setQrLoading(true);
      api.createDownloadToken(session.id)
        .then((res) => {
          setQrDataUrl(res.qrDataUrl);
          setDownloadUrl(res.downloadUrl);
        })
        .catch(console.warn)
        .finally(() => setQrLoading(false));
    }

    // 3. Track real printer completion or failure via WebSocket + status polling
    const unsubComplete = wsClient.on('print_completed', (payload: any) => {
      if ((session && payload.sessionId === session.id) || (activeJobIdRef.current && payload.jobId === activeJobIdRef.current)) {
        setPrintStatus('completed');
        setPrintMessage(t.printCompletedMsg.replace('{copies}', String(copies)));
      }
    });
    const unsubError = wsClient.on('printer_error', (payload: any) => {
      if ((session && payload.sessionId === session.id) || (activeJobIdRef.current && payload.jobId === activeJobIdRef.current)) {
        setPrintStatus('failed');
        setPrintMessage(payload.error || t.printFailedMsg);
      }
    });

    const finishedJobIdRef = { current: null as number | null };
    const pollId = window.setInterval(() => {
      const jobId = activeJobIdRef.current;
      if (!jobId || jobId === finishedJobIdRef.current) return;
      api.getPrintStatus(jobId)
        .then((job) => {
          if (job.status === 'completed') {
            finishedJobIdRef.current = jobId;
            setPrintStatus('completed');
            setPrintMessage(t.printCompletedMsg.replace('{copies}', String(copies)));
          } else if (job.status === 'failed') {
            finishedJobIdRef.current = jobId;
            setPrintStatus('failed');
            setPrintMessage(job.message || t.printFailedMsg);
          }
        })
        .catch(() => {});
    }, 1000);

    // Fallback check when no printJobId was dispatched (e.g., autoPrint disabled)
    const fallbackTimer = !activeJobIdRef.current
      ? window.setTimeout(() => {
          setPrintStatus('completed');
          setPrintMessage(t.printCompletedMsg.replace('{copies}', String(copies)));
        }, 4500)
      : null;

    return () => {
      unsubComplete();
      unsubError();
      window.clearInterval(pollId);
      if (fallbackTimer) window.clearTimeout(fallbackTimer);
    };
  }, [session, finalPhoto?.printJobId, copies, t.printCompletedMsg, t.printFailedMsg]);

  // Handle manual reprint if needed (short 1.5s debounce lets staff queue extra batches anytime)
  const handleReprint = async () => {
    if (!session || reprintCooldown) return;

    setReprintCooldown(true);
    window.setTimeout(() => setReprintCooldown(false), 1500);
    setPrintStatus('printing');
    setPrintMessage(t.printReprintDispatching.replace('{copies}', String(copies)));

    try {
      const job = await api.submitPrintJob({
        sessionId: session.id,
        copies: copies || 1,
        paperSize: '4x6',
        printerName: selectedPrinter
      });
      activeJobIdRef.current = job.jobId;
    } catch (err: any) {
      setPrintStatus('failed');
      setPrintMessage(err?.message || t.printFailedMsg);
    }
  };

  return (
    <div className="flex-1 flex flex-col justify-between px-6 py-4 max-w-7xl mx-auto w-full select-none animate-pop">
      {/* Title */}
      <div className="text-center mb-2 flex-shrink-0">
        <h2 className="text-3xl font-black text-neutral-900 tracking-tight">
          {t.printAndDownloadTitle}
        </h2>
        <p className="text-sm text-neutral-500 font-medium">
          {t.printScreenSubtitle}
        </p>
      </div>

      {/* 3 Main Display Cards: 1. Auto-Print & Status, 2. Live Boomerang GIF & Photo Preview, 3. QR Download */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 my-auto items-stretch">
        {/* Card 1: Print Status & Final Composition Preview */}
        <div className="paper-card bg-white rounded-3xl border-2 border-neutral-200 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-4">
              <div className="p-3 rounded-2xl bg-ischool-600 text-white">
                <Printer className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-xl font-black text-neutral-900 leading-none">
                  {t.printStatusTitle}
                </h3>
                <span className="text-xs font-bold text-neutral-500 mt-1 block">
                  {t.printCopiesNote.replace('{copies}', copies.toString())}
                </span>
              </div>
            </div>

            {/* Print Status Feedback Banner */}
            <div
              className={`p-4 rounded-2xl mb-4 flex items-center gap-3 text-sm font-bold ${
                printStatus === 'completed'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : printStatus === 'failed'
                  ? 'bg-rose-50 text-rose-800 border border-rose-200'
                  : 'bg-amber-50 text-amber-800 border border-amber-200'
              }`}
            >
              {printStatus === 'completed' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
              ) : printStatus === 'failed' ? (
                <AlertCircle className="w-5 h-5 text-rose-600 flex-shrink-0" />
              ) : (
                <Printer className="w-5 h-5 text-amber-600 flex-shrink-0" />
              )}
              <span>{printMessage}</span>
            </div>

            {/* Print Preview Thumbnail */}
            {finalPhoto?.jpgUrl && (
              <div className="w-full flex items-center justify-center p-2 bg-neutral-50 rounded-2xl border border-neutral-200 mb-3">
                <img
                  src={finalPhoto.jpgUrl}
                  alt={t.previewTitle}
                  className="max-h-48 object-contain rounded-xl"
                />
              </div>
            )}
          </div>

          <button
            onClick={handleReprint}
            disabled={reprintCooldown}
            className="w-full py-3 rounded-2xl bg-ischool-50 hover:bg-ischool-100 text-ischool-700 text-xs font-black flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-colors disabled:opacity-50"
          >
            <Printer className="w-4 h-4" />
            <span>{t.reprintButton}</span>
          </button>
        </div>

        {/* Card 2: Live Video MP4 or Boomerang GIF Preview */}
        <div className="paper-card bg-white rounded-3xl border-2 border-neutral-200 p-5 flex flex-col justify-between items-center text-center">
          <div className="w-full flex items-center justify-center gap-3 mb-3">
            <div className="p-3 rounded-2xl bg-orange-50 text-ischool-700 border border-orange-200">
              <Film className="w-6 h-6 text-ischool-600" />
            </div>
            <div className="text-left">
              <h3 className="text-xl font-black text-neutral-900 leading-none">
                {finalPhoto?.videoUrl ? t.videoCardTitle : t.gifCardTitle}
              </h3>
              <span className="text-xs font-bold text-neutral-500 mt-1 block">
                {finalPhoto?.videoUrl ? t.videoCardSubtitle : t.gifCardSubtitle}
              </span>
            </div>
          </div>

          {/* Live Video / GIF View */}
          <div className="flex-1 w-full flex items-center justify-center my-auto p-2">
            {finalPhoto?.videoUrl ? (
              <div className="relative rounded-2xl overflow-hidden border-2 border-neutral-200 max-h-64 flex items-center justify-center bg-black">
                <video
                  src={finalPhoto.videoUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
                  className="max-h-60 w-auto object-contain"
                />
                <div className="absolute top-2 right-2 px-2 py-0.5 rounded-md bg-ischool-600 text-white text-xs font-black">
                  {t.videoLiveTag}
                </div>
              </div>
            ) : finalPhoto?.gifUrl ? (
              <div className="relative rounded-2xl overflow-hidden border-2 border-neutral-200 max-h-64 flex items-center justify-center bg-black">
                <img
                  src={finalPhoto.gifUrl}
                  alt={t.gifCardTitle}
                  className="w-full h-full object-contain"
                />
                <div className="absolute top-2 right-2 px-2 py-0.5 rounded-md bg-ischool-600 text-white text-xs font-black">
                  {t.gifLoopTag}
                </div>
              </div>
            ) : (
              <div className="w-full h-56 rounded-2xl bg-neutral-100 flex items-center justify-center">
                <span className="text-xs font-bold text-neutral-500">
                  {t.gifGenerating}
                </span>
              </div>
            )}
          </div>

          <p className="text-xs font-bold text-ischool-800 bg-orange-50 px-3 py-1.5 rounded-xl border border-orange-200 mt-2">
            {finalPhoto?.videoUrl ? t.videoSaveHint : t.gifSaveHint}
          </p>
        </div>

        {/* Card 3: Mobile QR Code Download Card */}
        <div className="paper-card bg-white rounded-3xl border-2 border-neutral-200 p-5 flex flex-col justify-between items-center text-center">
          <div className="w-full flex items-center justify-center gap-3 mb-3">
            <div className="p-3 rounded-2xl bg-ischool-50 text-ischool-700 border border-ischool-200">
              <QrCode className="w-6 h-6 text-ischool-600" />
            </div>
            <div className="text-left">
              <h3 className="text-xl font-black text-neutral-900 leading-none">
                {t.mobileDownloadTitle}
              </h3>
              <span className="text-xs font-bold text-neutral-500 mt-1 block">
                {t.mobileDownloadSubtitle}
              </span>
            </div>
          </div>

          <div className="flex-1 flex flex-col items-center justify-center my-auto">
            {qrLoading ? (
              <div className="w-48 h-48 rounded-3xl bg-neutral-100 flex items-center justify-center">
                <span className="text-sm font-bold text-neutral-500">{t.loading}</span>
              </div>
            ) : qrDataUrl ? (
              <div className="p-3 bg-white rounded-3xl border-2 border-neutral-200 mb-2">
                <img src={qrDataUrl} alt={t.mobileDownloadTitle} className="w-44 h-44 object-contain" />
              </div>
            ) : (
              <div className="p-4 text-xs text-neutral-500">
                {t.downloadOffline}
              </div>
            )}

            <div className="flex items-center gap-1.5 text-xs font-bold text-neutral-700 max-w-xs mt-1">
              <Smartphone className="w-4 h-4 text-emerald-600 flex-shrink-0" />
              <span>{t.mobileDownloadFormats}</span>
            </div>

            {/* Connection mode badge */}
            <div className="mt-2 flex items-center gap-2">
              <span className={`px-2.5 py-1 rounded-full text-xs font-bold flex items-center gap-1.5 ${
                downloadUrl.includes('trycloudflare.com')
                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                  : 'bg-amber-100 text-amber-800 border border-amber-300'
              }`}>
                <span className={`w-2 h-2 rounded-full ${
                  downloadUrl.includes('trycloudflare.com') ? 'bg-emerald-500' : 'bg-amber-500'
                }`} />
                {downloadUrl.includes('trycloudflare.com')
                  ? t.onlineMode4G5G
                  : t.localLanMode}
              </span>

              <button
                onClick={() => {
                  if (session) {
                    setQrLoading(true);
                    api.createDownloadToken(session.id)
                      .then((res) => {
                        setQrDataUrl(res.qrDataUrl);
                        setDownloadUrl(res.downloadUrl);
                      })
                      .catch(console.warn)
                      .finally(() => setQrLoading(false));
                  }
                }}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-ischool-50 hover:bg-ischool-100 text-ischool-700 text-xs font-bold cursor-pointer transition-colors"
                title={t.refreshQr}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t.refreshQr}</span>
              </button>
            </div>

            <span className="text-xs font-semibold text-neutral-500 mt-1">
              {t.sessionLabel}: {session?.session_code}
            </span>
          </div>

          <div className="w-full mt-2 text-xs text-neutral-500 font-medium">
            {t.qrExpire24h}
          </div>
        </div>
      </div>

      {/* Bottom Controls */}
      <div className="flex items-center justify-between mt-4 pt-3 border-t border-neutral-200 flex-shrink-0">
        <div className="text-xs font-bold text-neutral-500">
          {t.thankYouFooter}
        </div>

        <TouchButton
          variant="primary"
          size="lg"
          onClick={() => {
            soundService.playCelebrationChime();
            setScreen('COMPLETE');
          }}
          icon={<ArrowRight className="w-5 h-5" />}
          className="px-10"
        >
          {t.finishButton}
        </TouchButton>
      </div>
    </div>
  );
};
