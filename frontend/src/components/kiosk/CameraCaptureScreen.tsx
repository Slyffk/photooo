import React, { useRef, useState, useEffect, useCallback } from 'react';
import { Camera, RefreshCw, Volume2, VolumeX, Sparkles, AlertCircle, CheckCircle2, RotateCcw, FlipHorizontal2, Loader2 } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useKiosk, PREVIEW_PENDING_FILENAME } from '../../context/KioskContext';
import type { CapturedPhoto } from '../../types';
import { TouchButton } from '../common/TouchButton';
import {
  cameraAdapter,
  PREFERRED_CAMERA_STORAGE_KEY,
  type VideoDeviceInfo
} from '../../services/cameraAdapter';
import { api } from '../../services/api';
import { soundService } from '../../services/audioService';
import { wsClient } from '../../services/websocket';
import { displaySync } from '../../services/displaySync';

function getFullResPhotoUrl(photo: CapturedPhoto): string {
  if (photo.file_path?.startsWith('/storage/')) return photo.file_path;
  if (photo.file_path && photo.session_id) {
    const filename = photo.file_path.split(/[\\/]/).pop();
    if (filename) return `/storage/sessions/${photo.session_id}/captured/${filename}`;
  }
  return photo.dataUrl || '';
}

interface FullResTemplateSlotProps {
  slot: any;
  shotIdx: number;
  photo?: CapturedPhoto;
  isCurrent: boolean;
  canvasWidth: number;
  canvasHeight: number;
}

const FullResTemplateSlot: React.FC<FullResTemplateSlotProps> = ({
  slot,
  shotIdx,
  photo,
  isCurrent,
  canvasWidth,
  canvasHeight,
}) => {
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const isPendingCamera = !!photo && photo.original_filename === PREVIEW_PENDING_FILENAME;
  const fullResUrl = photo && !isPendingCamera ? getFullResPhotoUrl(photo) : '';
  const displayUrl = failedUrl === fullResUrl ? (photo?.dataUrl || '') : fullResUrl;
  const isDownloadingFullRes = !!displayUrl && loadedUrl !== displayUrl && failedUrl !== fullResUrl;
  const showSpinner = isPendingCamera || isDownloadingFullRes;

  return (
    <div
      className={`absolute overflow-hidden flex items-center justify-center transition-colors ${
        isCurrent && !photo
          ? 'ring-2 ring-ischool-500 bg-ischool-500/25'
          : 'bg-neutral-900/75'
      }`}
      style={{
        left: `${(slot.x / canvasWidth) * 100}%`,
        top: `${(slot.y / canvasHeight) * 100}%`,
        width: `${(slot.width / canvasWidth) * 100}%`,
        height: `${(slot.height / canvasHeight) * 100}%`,
        borderRadius: slot.radius ? `${slot.radius * 0.25}px` : 0,
      }}
    >
      {photo ? (
        <>
          {isPendingCamera ? (
            photo.dataUrl ? (
              <img
                src={photo.dataUrl}
                alt={`Shot ${shotIdx + 1} preview`}
                className="w-full h-full object-cover opacity-35"
              />
            ) : null
          ) : (
            displayUrl && (
              <img
                src={displayUrl}
                alt={`Shot ${shotIdx + 1}`}
                onLoad={() => setLoadedUrl(displayUrl)}
                onError={() => setFailedUrl(fullResUrl)}
                className="w-full h-full object-cover"
              />
            )
          )}

          {showSpinner && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/45">
              <Loader2 className="w-5 h-5 text-white animate-spin" />
            </div>
          )}
        </>
      ) : (
        <span className="text-[11px] font-black text-white/80">
          {shotIdx + 1}
        </span>
      )}
    </div>
  );
};

export const CameraCaptureScreen: React.FC = () => {
  const { t } = useLanguage();
  const { mode, template, session, addCapturedPhoto, retakeSingleShot, setScreen, capturedPhotos, composeFinalPhoto, error } = useKiosk();

  const videoRef = useRef<HTMLVideoElement>(null);

  const [cameras, setCameras] = useState<VideoDeviceInfo[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [countdownSeconds, setCountdownSeconds] = useState<number>(0); // 0 = Instant, 3 = 3s, 5 = 5s
  const [shutterDelayMs, setShutterDelayMs] = useState<number>(0); // Loaded dynamically from DB settings
  const [currentCountdown, setCurrentCountdown] = useState<number | null>(null);
  const [isCapturing, setIsCapturing] = useState<boolean>(false);
  const [flashActive, setFlashActive] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [isMirrored, setIsMirrored] = useState<boolean>(
    () => localStorage.getItem('ischool_kiosk_mirror') !== 'false'
  );
  const [isSimulatedFeed, setIsSimulatedFeed] = useState<boolean>(false);
  const [permissionDenied, setPermissionDenied] = useState<boolean>(false);
  const [latestShotPreview, setLatestShotPreview] = useState<string | null>(null);
  const [shotNotice, setShotNotice] = useState<string | null>(null);
  const [isAllDone, setIsAllDone] = useState<boolean>(false);
  const [isRetaking, setIsRetaking] = useState<boolean>(false);
  const templateBoxWrapRef = useRef<HTMLDivElement>(null);
  const [templateBoxSize, setTemplateBoxSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });

  // Load camera shutter compensation delay from backend system settings (no hardcoded frontend delay)
  useEffect(() => {
    api.getSettings()
      .then((res) => {
        const parsed = parseInt(res.settings?.shutter_delay_ms || '0', 10);
        if (Number.isFinite(parsed) && parsed >= 0) {
          setShutterDelayMs(parsed);
        }
      })
      .catch(() => {});
  }, []);

  // Parse template slots to derive exact slot aspect ratio and overlay position
  const templateSlots = React.useMemo(() => {
    if (!template?.photo_slots_json) return [];
    try {
      return JSON.parse(template.photo_slots_json);
    } catch {
      return [];
    }
  }, [template]);

  // Target total shots accurately derived from template slots or session
  const totalShots = React.useMemo(() => {
    if (templateSlots.length > 0) {
      const indices = new Set(templateSlots.map((s: any) => (s.shotIndex !== undefined ? s.shotIndex : null)));
      indices.delete(null);
      if (indices.size > 0) return indices.size;
      return templateSlots.length;
    }
    return session?.photo_count || (mode === 'single' ? 1 : mode === 'group' ? 3 : 4);
  }, [templateSlots, session, mode]);

  // Lowest unused shot index (1..totalShots) so manual + hotfolder never collide
  const currentShotIndex = React.useMemo(() => {
    const used = new Set(capturedPhotos.map((p) => p.shot_index));
    let idx = 1;
    while (used.has(idx) && idx < totalShots) idx++;
    return idx;
  }, [capturedPhotos, totalShots]);

  const allDoneTriggeredRef = useRef<boolean>(false);
  const capturingLockRef = useRef<boolean>(false);
  useEffect(() => {
    allDoneTriggeredRef.current = false;
    capturingLockRef.current = false;
  }, [session?.id]);

  // Recover capture lock if composition failed on CAMERA screen
  useEffect(() => {
    if (error) {
      allDoneTriggeredRef.current = false;
      setIsAllDone(false);
    }
  }, [error]);

  // Sync countdown, flash, mirror, and shot progress to Customer TV Display
  useEffect(() => {
    displaySync.broadcast({
      countdown: currentCountdown,
      flash: flashActive,
      currentShot: currentShotIndex,
      totalShots,
      mirror: isMirrored
    });
  }, [currentCountdown, flashActive, currentShotIndex, totalShots, isMirrored]);

  // Current active slot for the currentShotIndex
  const activeSlot = React.useMemo(() => {
    if (templateSlots.length === 0) return null;
    const shotIdx = currentShotIndex - 1;
    const matched = templateSlots.find((s: any) => s.shotIndex === shotIdx);
    return matched || templateSlots[shotIdx % templateSlots.length] || templateSlots[0];
  }, [templateSlots, currentShotIndex]);

  const canvasWidth = template?.canvas_width || 726;
  const canvasHeight = template?.canvas_height || 1024;

  // Measure left template preview wrapper so rendered template always keeps exact natural aspect ratio
  useEffect(() => {
    const el = templateBoxWrapRef.current;
    if (!el) return;

    const updateSize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        const scale = Math.min(w / canvasWidth, h / canvasHeight);
        setTemplateBoxSize({
          width: Math.floor(canvasWidth * scale),
          height: Math.floor(canvasHeight * scale),
        });
      }
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [canvasWidth, canvasHeight, template?.id]);

  // Frame padding around the slot to show the template's cute border / decorations
  const pad = 24;
  const padX = activeSlot ? Math.min(pad, activeSlot.x, canvasWidth - (activeSlot.x + activeSlot.width)) : 0;
  const padY = activeSlot ? Math.min(pad, activeSlot.y, canvasHeight - (activeSlot.y + activeSlot.height)) : 0;

  const totalBoxWidth = activeSlot ? activeSlot.width + 2 * padX : 16;
  const totalBoxHeight = activeSlot ? activeSlot.height + 2 * padY : 9;
  const slotAspectRatio = totalBoxWidth / totalBoxHeight;

  // Percentage positioning of video inside the frame container
  const videoLeftPct = activeSlot ? (padX / totalBoxWidth) * 100 : 0;
  const videoTopPct = activeSlot ? (padY / totalBoxHeight) * 100 : 0;
  const videoWidthPct = activeSlot ? (activeSlot.width / totalBoxWidth) * 100 : 100;
  const videoHeightPct = activeSlot ? (activeSlot.height / totalBoxHeight) * 100 : 100;
  const videoRadius = activeSlot?.radius ? Math.min(24, activeSlot.radius * 1.5) : 16;

  // Initialize camera preview - automatically use saved/physical camera, yielding TV tab only if driver locks single-client
  const relayTimerRef = useRef<number | null>(null);
  const yieldedRef = useRef<boolean>(false);
  const isMirroredRef = useRef<boolean>(isMirrored);

  useEffect(() => {
    isMirroredRef.current = isMirrored;
  }, [isMirrored]);

  const startRelayLoop = useCallback(() => {
    if (relayTimerRef.current) window.clearInterval(relayTimerRef.current);
    const canvas = document.createElement('canvas');
    relayTimerRef.current = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || !video.videoWidth) return;
      const w = 640;
      const h = Math.round((video.videoHeight / video.videoWidth) * w);
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      if (isMirroredRef.current) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, 0, 0, w, h);
      ctx.restore();
      displaySync.broadcast({ relayFrameDataUrl: canvas.toDataURL('image/jpeg', 0.72) });
    }, 55);
  }, []);

  const initCamera = useCallback(async (targetDeviceId?: string, isCancelled?: () => boolean) => {
    if (!videoRef.current) return;

    setPermissionDenied(false);
    const savedId = targetDeviceId || localStorage.getItem(PREFERRED_CAMERA_STORAGE_KEY) || undefined;
    let res = await cameraAdapter.startStream(videoRef.current, savedId);
    if (isCancelled?.()) return;

    // If hardware driver refused simultaneous access because TV Display held it, claim it for Capture and relay preview
    if (res.isSimulated && !res.permissionDenied && res.error) {
      yieldedRef.current = true;
      displaySync.broadcast({ requestCameraYield: true });
      await new Promise((r) => setTimeout(r, 420));
      if (isCancelled?.() || !videoRef.current) return;
      res = await cameraAdapter.startStream(videoRef.current, savedId);
      if (isCancelled?.()) return;
    }

    if (!res.success && !res.isSimulated) return;

    setCameras(res.devices);
    if (res.activeDeviceId) {
      setSelectedCameraId(res.activeDeviceId);
      displaySync.broadcast({ cameraDeviceId: res.activeDeviceId });
    }
    setIsSimulatedFeed(res.isSimulated);
    setPermissionDenied(!!res.permissionDenied);

    if (!res.isSimulated && yieldedRef.current) {
      startRelayLoop();
    }
  }, [startRelayLoop]);

  useEffect(() => {
    let cancelled = false;
    initCamera(undefined, () => cancelled);

    return () => {
      cancelled = true;
      if (relayTimerRef.current) {
        window.clearInterval(relayTimerRef.current);
        relayTimerRef.current = null;
      }
      cameraAdapter.stopStream();
      if (yieldedRef.current) {
        displaySync.broadcast({ requestCameraYield: false });
        yieldedRef.current = false;
      }
    };
  }, [initCamera]);

  // Handle camera switch & sync to TV Display
  const handleSwitchCamera = async (deviceId: string) => {
    setSelectedCameraId(deviceId);
    localStorage.setItem(PREFERRED_CAMERA_STORAGE_KEY, deviceId);
    displaySync.broadcast({ cameraDeviceId: deviceId });
    if (videoRef.current) {
      const res = await cameraAdapter.startStream(videoRef.current, deviceId);
      setIsSimulatedFeed(res.isSimulated);
      setPermissionDenied(!!res.permissionDenied);
    }
  };

  // Trigger flash effect
  const triggerFlash = useCallback(() => {
    setFlashActive(true);
    setTimeout(() => setFlashActive(false), 450);
  }, []);

  const finishCaptureFlow = useCallback(() => {
    if (allDoneTriggeredRef.current || capturedPhotos.length < totalShots) return;
    allDoneTriggeredRef.current = true;
    setIsAllDone(true);
    cameraAdapter.stopStream();
    composeFinalPhoto();
  }, [composeFinalPhoto, capturedPhotos.length, totalShots]);

  const lastCapturedPhoto = capturedPhotos.length > 0 ? capturedPhotos[capturedPhotos.length - 1] : null;
  const isAwaitingConfirm = capturedPhotos.length >= totalShots && !isAllDone;

  // Listen for WebSocket photo_captured event (physical camera direct shot)
  useEffect(() => {
    const unsub = wsClient.on('photo_captured', (payload: any) => {
      if (!session || payload.sessionId !== session.id) return;

      triggerFlash();
      soundService.playShutterSound();

      if (payload.dataUrl || payload.filePath) {
        setLatestShotPreview(payload.dataUrl || payload.filePath);
      }

      const notice = t.cameraShotDoneToast.replace('{shot}', String(payload.shotIndex));
      setShotNotice(notice);
      setTimeout(() => setShotNotice(null), 2500);
    });

    return () => unsub();
  }, [session, triggerFlash, t]);

  // Manual Trigger (Spacebar, Enter, or Touchscreen Shutter Button)
  const triggerManualShot = useCallback(async () => {
    if (capturingLockRef.current || isCapturing || isRetaking || isAllDone || allDoneTriggeredRef.current || capturedPhotos.length >= totalShots) return;
    capturingLockRef.current = true;
    setIsCapturing(true);

    let shutterTimer: number | null = null;
    try {
      let shutterFired = false;
      const fireShutter = () => {
        if (shutterFired) return;
        shutterFired = true;
        api.triggerCameraShutter().catch(() => null);
      };

      // Trigger EOS shutter ahead of countdown completion by configured shutterDelayMs
      if (countdownSeconds > 0) {
        const totalMs = countdownSeconds * 1000;
        const leadMs = Math.max(0, Math.min(shutterDelayMs, totalMs));
        if (leadMs > 0) {
          shutterTimer = window.setTimeout(fireShutter, totalMs - leadMs);
        }

        for (let sec = countdownSeconds; sec > 0; sec--) {
          setCurrentCountdown(sec);
          soundService.playCountdownBeep(sec === 1);
          await new Promise((r) => setTimeout(r, 1000));
        }
        setCurrentCountdown(null);
        fireShutter();
      } else {
        // Instant mode: trigger camera shutter first, then wait shutterDelayMs before UI flash & sound
        fireShutter();
        if (shutterDelayMs > 0) {
          await new Promise((r) => setTimeout(r, shutterDelayMs));
        }
      }

      const shotIdx = currentShotIndex;
      triggerFlash();
      soundService.playShutterSound();

      const previewBase64 = cameraAdapter.captureFrame(isMirrored, {
        maxWidth: 720,
        quality: 0.72,
        mimeType: 'image/jpeg'
      });
      setLatestShotPreview(previewBase64);

      await addCapturedPhoto(shotIdx, previewBase64, true);

      const notice = t.cameraShotDoneToast.replace('{shot}', String(shotIdx));
      setShotNotice(notice);
      setTimeout(() => setShotNotice(null), 1800);
    } catch (err) {
      console.error('Error during manual shot:', err);
    } finally {
      if (shutterTimer !== null) window.clearTimeout(shutterTimer);
      capturingLockRef.current = false;
      setIsCapturing(false);
      setCurrentCountdown(null);
    }
  }, [isCapturing, isRetaking, isAllDone, capturedPhotos.length, totalShots, countdownSeconds, shutterDelayMs, currentShotIndex, isMirrored, triggerFlash, addCapturedPhoto, t]);

  // Keyboard shortcut listener: Spacebar or Enter triggers shot (ignore typing in inputs)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }
      if (e.code === 'Space' || e.key === ' ' || e.code === 'Enter') {
        e.preventDefault();
        triggerManualShot();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [triggerManualShot]);

  // Retake previous shot
  const handleRetakeLast = async () => {
    if (capturedPhotos.length === 0 || isCapturing || isRetaking) return;
    const lastPhoto = capturedPhotos[capturedPhotos.length - 1];
    if (lastPhoto) {
      setIsRetaking(true);
      try {
        await retakeSingleShot(lastPhoto.id);
        allDoneTriggeredRef.current = false;
        setIsAllDone(false);
        setLatestShotPreview(
          capturedPhotos.length > 1
            ? capturedPhotos[capturedPhotos.length - 2].dataUrl || capturedPhotos[capturedPhotos.length - 2].file_path
            : null
        );
      } finally {
        setIsRetaking(false);
      }
    }
  };

  return (
    <div className="relative flex-1 flex flex-col min-h-0 justify-between px-6 py-2 max-w-[1520px] mx-auto w-full select-none">
      {/* Full screen Flash overlay */}
      {flashActive && (
        <div className="fixed inset-0 bg-white z-50 pointer-events-none animate-flash" />
      )}

      {/* Top Bar with Camera Controls & Photographer Status */}
      <div className="flex-shrink-0 flex items-center justify-between z-10 mb-2">
        <div className="flex items-center gap-3">
          {/* Shot Progress Dots */}
          <div className="paper-card flex items-center gap-1.5 bg-white px-3 py-1.5 rounded-2xl border border-neutral-200">
            {Array.from({ length: totalShots }).map((_, idx) => {
              const shotNum = idx + 1;
              const isCaptured = capturedPhotos.some((p) => p.shot_index === shotNum);
              const isCurrent = !isCaptured && shotNum === currentShotIndex;

              return (
                <div
                  key={shotNum}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-black transition-colors ${
                    isCaptured
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                      : isCurrent
                      ? 'bg-ischool-600 text-white'
                      : 'bg-neutral-100 text-neutral-400'
                  }`}
                >
                  {isCaptured ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <span>{shotNum}</span>
                  )}
                </div>
              );
            })}
          </div>

          {permissionDenied && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-100 text-rose-800 text-xs font-bold border border-rose-300">
              <AlertCircle className="w-4 h-4 text-rose-600" />
              <span>{t.cameraAllowPrompt}</span>
            </div>
          )}
        </div>

        {/* Timer selector & Controls */}
        <div className="flex items-center gap-3">
          {/* Sound Toggle */}
          <button
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              soundService.setSoundEnabled(next);
            }}
            className="paper-card p-3 rounded-2xl bg-white border border-neutral-200 text-neutral-700 hover:text-neutral-900 cursor-pointer active:scale-95"
            aria-label="Toggle Sound"
          >
            {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5 text-neutral-400" />}
          </button>

          {/* Countdown Buttons (0s, 3s, 5s) */}
          <div className="paper-card flex items-center bg-white p-1.5 rounded-2xl border border-neutral-200 gap-1">
            {[0, 3, 5].map((sec) => (
              <button
                key={sec}
                disabled={isCapturing}
                onClick={() => setCountdownSeconds(sec)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  countdownSeconds === sec
                    ? 'bg-ischool-600 text-white'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {sec === 0 ? t.cameraTimerInstant : `${sec}s`}
              </button>
            ))}
          </div>

          {/* Flip Horizontal Toggle */}
          <button
            disabled={isCapturing}
            onClick={() => {
              const next = !isMirrored;
              setIsMirrored(next);
              localStorage.setItem('ischool_kiosk_mirror', String(next));
            }}
            className={`paper-card flex items-center gap-2 px-3.5 py-2.5 rounded-2xl border text-xs font-bold transition-colors cursor-pointer active:scale-95 ${
              isMirrored
                ? 'bg-ischool-600 text-white border-ischool-600'
                : 'bg-white text-neutral-700 border-neutral-200 hover:bg-neutral-50'
            }`}
            title={t.flipCamera}
            aria-label={t.flipCamera}
          >
            <FlipHorizontal2 className="w-4 h-4" />
            <span>{t.flipCamera}</span>
          </button>

          {/* Camera switcher if multiple detected */}
          {cameras.length > 1 && (
            <button
              disabled={isCapturing}
              onClick={() => {
                const currentIndex = cameras.findIndex((c) => c.deviceId === selectedCameraId);
                const nextDevice = cameras[(currentIndex + 1) % cameras.length];
                if (nextDevice) handleSwitchCamera(nextDevice.deviceId);
              }}
              className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-white/90 border border-cream-200 shadow-soft text-xs font-bold text-neutral-700 hover:bg-white cursor-pointer active:scale-95"
            >
              <RefreshCw className="w-4 h-4" />
              <span>{t.switchCamera}</span>
            </button>
          )}
        </div>
      </div>

      {/* Middle Row: Outside Left Full-Res Template Preview + Main Viewfinder Frame */}
      <div className="flex-1 min-h-0 w-full flex items-stretch gap-5">
        {/* Left-Side Full-Res Camera Photo Template Preview (outside viewfinder box, exact aspect ratio) */}
        {template && templateSlots.length > 0 && (() => {
          const pendingCount = capturedPhotos.filter((p) => p.original_filename === PREVIEW_PENDING_FILENAME).length;
          const fullResCount = capturedPhotos.length - pendingCount;

          return (
            <div className="hidden lg:flex flex-col w-72 xl:w-80 2xl:w-96 flex-shrink-0 paper-card bg-white/95 rounded-3xl border-2 border-neutral-200 p-3 shadow-soft gap-2">
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-1.5 text-xs font-black text-neutral-800 truncate">
                  {pendingCount > 0 && <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600 flex-shrink-0" />}
                  <span className="truncate">{t.cameraFullResPreviewTitle}</span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-black flex-shrink-0">
                  {fullResCount}/{totalShots}
                </span>
              </div>

              <div
                ref={templateBoxWrapRef}
                className="flex-1 min-h-0 w-full flex items-center justify-center"
              >
                <div
                  className="relative overflow-hidden rounded-xl border border-neutral-200 shadow-md bg-neutral-100"
                  style={
                    templateBoxSize.width > 0 && templateBoxSize.height > 0
                      ? { width: `${templateBoxSize.width}px`, height: `${templateBoxSize.height}px` }
                      : { aspectRatio: `${canvasWidth} / ${canvasHeight}`, maxWidth: '100%', maxHeight: '100%' }
                  }
                >
                  {templateSlots.map((slot: any, i: number) => {
                    const shotIdx = slot.shotIndex !== undefined ? slot.shotIndex : i;
                    const matchedPhoto = capturedPhotos.find((p) => p.shot_index === shotIdx + 1);
                    const isCurrent = shotIdx === currentShotIndex - 1;

                    return (
                      <FullResTemplateSlot
                        key={i}
                        slot={slot}
                        shotIdx={shotIdx}
                        photo={matchedPhoto}
                        isCurrent={isCurrent}
                        canvasWidth={canvasWidth}
                        canvasHeight={canvasHeight}
                      />
                    );
                  })}

                  {(template.overlay_url || template.thumbnail_url) && (
                    <img
                      src={template.overlay_url || template.thumbnail_url}
                      alt=""
                      className="absolute inset-0 w-full h-full object-fill pointer-events-none z-10"
                    />
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {/* Main Viewfinder Frame Container */}
        <div className="relative flex-1 min-w-0 min-h-0 flex items-center justify-center p-2 overflow-hidden bg-neutral-950/20 rounded-3xl border border-cream-200">
          {/* Focused Active Slot Viewfinder Box with Live Frame Overlay */}
          <div
            className="relative rounded-3xl overflow-hidden shadow-2xl flex items-center justify-center border-4 border-white bg-black transition-all duration-300 ease-out"
            style={{
              aspectRatio: slotAspectRatio,
              height: '100%',
              maxHeight: '100%',
              maxWidth: '100%',
            }}
          >
            {/* Inner Video Stream (or Final Shot Review Preview) filling exact slot hole */}
            <div
              className="absolute overflow-hidden"
              style={{
                left: `${videoLeftPct}%`,
                top: `${videoTopPct}%`,
                width: `${videoWidthPct}%`,
                height: `${videoHeightPct}%`,
                borderRadius: `${videoRadius}px`,
              }}
            >
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover ${isMirrored ? 'scale-x-[-1]' : ''} ${
                  isAwaitingConfirm && lastCapturedPhoto ? 'hidden' : ''
                }`}
              />
              {isAwaitingConfirm && lastCapturedPhoto && (
                <img
                  src={
                    lastCapturedPhoto.original_filename !== PREVIEW_PENDING_FILENAME
                      ? getFullResPhotoUrl(lastCapturedPhoto) || lastCapturedPhoto.dataUrl || lastCapturedPhoto.file_path
                      : lastCapturedPhoto.dataUrl || lastCapturedPhoto.file_path
                  }
                  alt={`Shot ${totalShots}`}
                  className="w-full h-full object-cover"
                />
              )}
            </div>

          {/* Live Transparent Template Frame Overlay directly on the slot */}
          {template?.overlay_url && activeSlot && (
            <div className="absolute inset-0 pointer-events-none z-10">
              <svg
                viewBox={`${activeSlot.x - padX} ${activeSlot.y - padY} ${totalBoxWidth} ${totalBoxHeight}`}
                className="w-full h-full"
                preserveAspectRatio="none"
              >
                <image
                  href={template.overlay_url}
                  width={canvasWidth}
                  height={canvasHeight}
                />
              </svg>
            </div>
          )}

          {/* Framing Corner Guidelines */}
          <div
            className="absolute pointer-events-none border border-white/30 z-20"
            style={{
              left: `${videoLeftPct}%`,
              top: `${videoTopPct}%`,
              width: `${videoWidthPct}%`,
              height: `${videoHeightPct}%`,
              borderRadius: `${videoRadius}px`,
            }}
          >
            <div className="absolute top-2 left-2 w-4 h-4 border-t-2 border-l-2 border-white/80" />
            <div className="absolute top-2 right-2 w-4 h-4 border-t-2 border-r-2 border-white/80" />
            <div className="absolute bottom-2 left-2 w-4 h-4 border-b-2 border-l-2 border-white/80" />
            <div className="absolute bottom-2 right-2 w-4 h-4 border-b-2 border-r-2 border-white/80" />
          </div>

          {/* Floating Slot Badge */}
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-4 py-1.5 rounded-full bg-black/75 text-white text-xs font-black border border-white/20 flex items-center gap-2 whitespace-nowrap">
            <span className={`w-2 h-2 rounded-full ${isAwaitingConfirm ? 'bg-emerald-400' : 'bg-rose-500'}`} />
            <span>
              {isAwaitingConfirm
                ? t.cameraAwaitingConfirmBadge.replace('{total}', String(totalShots))
                : t.cameraSlotProgress
                    .replace('{current}', String(currentShotIndex))
                    .replace('{total}', String(totalShots))}
            </span>
          </div>

          {/* Toast Notification when photo captured */}
          {shotNotice && (
            <div className="absolute top-14 left-1/2 -translate-x-1/2 z-30 px-5 py-2.5 rounded-2xl bg-emerald-600 text-white text-sm font-black animate-pop flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-white" />
              <span>{shotNotice}</span>
            </div>
          )}

          {/* Giant Countdown Overlay */}
          {currentCountdown !== null && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/35 pointer-events-none">
              <div className="w-44 h-44 rounded-full bg-white flex flex-col items-center justify-center animate-pop border-4 border-ischool-500">
                <span className="text-8xl font-black text-neutral-900 leading-none">
                  {currentCountdown}
                </span>
                <span className="text-xs font-black text-neutral-500 mt-2">
                  {t.capturingNow}
                </span>
              </div>
            </div>
          )}

          {/* Completion Overlay */}
          {isAllDone && (
            <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/60 animate-pop">
              <div className="bg-white rounded-3xl p-8 max-w-md text-center border-2 border-ischool-500 flex flex-col items-center gap-3">
                <div className="w-16 h-16 rounded-full bg-ischool-100 flex items-center justify-center text-ischool-600 mb-1">
                  <Sparkles className="w-8 h-8 animate-spin" />
                </div>
                <h3 className="text-2xl font-black text-neutral-900">
                  {t.cameraAllShotsDone.replace('{total}', String(totalShots))}
                </h3>
                <p className="text-sm font-medium text-neutral-500">
                  {t.loading}
                </p>
              </div>
            </div>
          )}

          {/* Latest Captured Thumbnail Pip */}
          {latestShotPreview && !currentCountdown && !isAllDone && !isAwaitingConfirm && (
            <div className="absolute bottom-4 right-4 z-20 w-24 h-24 rounded-2xl overflow-hidden border-2 border-white animate-pop bg-neutral-900">
              <img src={latestShotPreview} alt="Captured shot preview" className="w-full h-full object-cover" />
              <div className="absolute bottom-1 right-1 bg-black/75 px-1.5 py-0.5 rounded text-xs font-bold text-white">
                {t.cameraShotBadge.replace('{num}', String(capturedPhotos.length))}
              </div>
            </div>
          )}
          </div>
        </div>
      </div>

      {/* Bottom Action Control Bar */}
      <div className="flex-shrink-0 flex items-center justify-between mt-2 pt-2 z-20">
        {/* Back Button */}
        <TouchButton
          variant="secondary"
          size="md"
          disabled={isCapturing || isRetaking || isAllDone}
          onClick={() => {
            cameraAdapter.stopStream();
            setScreen('TEMPLATE_SELECT');
          }}
        >
          {t.back}
        </TouchButton>

        {/* Center Controls: Main Trigger / Final Confirmation + Retake */}
        <div className="flex items-center gap-4">
          {isAwaitingConfirm ? (
            <>
              <TouchButton
                variant="outline"
                size="lg"
                disabled={isCapturing || isRetaking}
                onClick={handleRetakeLast}
                className="border-neutral-300 text-neutral-700 hover:bg-neutral-100 px-6 py-3.5"
                icon={<RotateCcw className="w-5 h-5 text-neutral-600" />}
              >
                {t.cameraRetakeLastShot}
              </TouchButton>

              <TouchButton
                variant="primary"
                size="lg"
                disabled={isCapturing || isRetaking || isAllDone}
                onClick={finishCaptureFlow}
                className="px-10 py-3.5 text-lg font-black"
                icon={<CheckCircle2 className="w-6 h-6" />}
              >
                {t.cameraConfirmFinalShot}
              </TouchButton>
            </>
          ) : (
            <>
              {capturedPhotos.length > 0 && !isAllDone && (
                <TouchButton
                  variant="outline"
                  size="md"
                  disabled={isCapturing || isRetaking}
                  onClick={handleRetakeLast}
                  className="border-neutral-300 text-neutral-700 hover:bg-neutral-100"
                  icon={<RotateCcw className="w-4 h-4 text-neutral-500" />}
                >
                  {t.cameraRetakePrev}
                </TouchButton>
              )}

              {/* Main Shutter Button for Photographer / Touch Screen / Spacebar */}
              <TouchButton
                variant="primary"
                size="lg"
                disabled={isCapturing || isRetaking || isAllDone || capturedPhotos.length >= totalShots}
                onClick={triggerManualShot}
                className="px-10 py-3.5 text-lg font-black"
                icon={<Camera className="w-6 h-6" />}
              >
                {isCapturing
                  ? `${t.loading}`
                  : isAllDone
                  ? t.allShotsCompleted
                  : `${t.cameraTriggerManual} (${currentShotIndex}/${totalShots})`}
              </TouchButton>
            </>
          )}
        </div>

        {/* Balance right spacer */}
        <div className="w-24" />
      </div>
    </div>
  );
};
