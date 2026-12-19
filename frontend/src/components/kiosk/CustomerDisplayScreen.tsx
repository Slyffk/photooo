import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, QrCode } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import {
  CameraAdapter,
  PREFERRED_CAMERA_STORAGE_KEY
} from '../../services/cameraAdapter';
import { displaySync, type DisplaySyncState } from '../../services/displaySync';

interface SlotDef {
  x: number;
  y: number;
  width: number;
  height: number;
  radius?: number;
  shotIndex?: number;
}

export const CustomerDisplayScreen: React.FC = () => {
  const { t, setLanguage } = useLanguage();
  const { theme } = useTheme();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const framedVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraRef = useRef<CameraAdapter | null>(null);

  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [yieldedToController, setYieldedToController] = useState<boolean>(false);
  const [syncState, setSyncState] = useState<DisplaySyncState>(() => ({
    screen: 'HOME',
    countdown: null,
    flash: false,
    mirror: localStorage.getItem('ischool_kiosk_mirror') !== 'false'
  }));

  // Start Live Camera Mirror automatically using saved/physical camera (no manual switch needed)
  useEffect(() => {
    if (yieldedToController) {
      cameraRef.current?.stopStream();
      return;
    }

    let cancelled = false;
    const adapter = cameraRef.current || new CameraAdapter();
    cameraRef.current = adapter;

    const initCamera = async () => {
      if (!videoRef.current || cancelled) return;
      const res = await adapter.startStream(
        videoRef.current,
        syncState.cameraDeviceId || undefined,
        1920,
        1080
      );
      if (!cancelled && res.activeDeviceId) {
        setSelectedCameraId(res.activeDeviceId);
      }
    };

    initCamera();

    return () => {
      cancelled = true;
      adapter.stopStream();
    };
  }, [yieldedToController]);

  // Subscribe to Laptop Controller updates
  useEffect(() => {
    const unsubscribe = displaySync.subscribe((incoming) => {
      if (incoming.language) {
        setLanguage(incoming.language);
      }
      if (typeof incoming.requestCameraYield === 'boolean') {
        setYieldedToController(incoming.requestCameraYield);
      }
      if (incoming.cameraDeviceId && incoming.cameraDeviceId !== selectedCameraId && !yieldedToController) {
        setSelectedCameraId(incoming.cameraDeviceId);
        if (cameraRef.current && videoRef.current) {
          cameraRef.current.startStream(videoRef.current, incoming.cameraDeviceId, 1920, 1080).catch(console.warn);
        }
      }
      setSyncState((prev) => ({
        ...prev,
        ...incoming
      }));
    });

    return () => unsubscribe();
  }, [setLanguage, selectedCameraId, yieldedToController]);

  const parsedSlots = useMemo<SlotDef[]>(() => {
    if (!syncState.templateSlotsJson) return [];
    try {
      return JSON.parse(syncState.templateSlotsJson);
    } catch {
      return [];
    }
  }, [syncState.templateSlotsJson]);

  const showResultOverlay =
    (syncState.screen === 'FINAL_PREVIEW' || syncState.screen === 'PRINT_DOWNLOAD') &&
    (syncState.finalPhotoJpgUrl || syncState.finalPhotoVideoUrl || syncState.finalPhotoGifUrl);

  const canvasW = syncState.canvasWidth || 726;
  const canvasH = syncState.canvasHeight || 1024;
  const activeShotIdx = (syncState.currentShot || 1) - 1;

  const activeSlot = useMemo(() => {
    if (parsedSlots.length === 0) return null;
    const matched = parsedSlots.find((s) => s.shotIndex === activeShotIdx);
    return matched || parsedSlots[activeShotIdx % parsedSlots.length] || parsedSlots[0];
  }, [parsedSlots, activeShotIdx]);

  const pad = 24;
  const padX = activeSlot ? Math.min(pad, activeSlot.x, canvasW - (activeSlot.x + activeSlot.width)) : 0;
  const padY = activeSlot ? Math.min(pad, activeSlot.y, canvasH - (activeSlot.y + activeSlot.height)) : 0;
  const totalBoxWidth = activeSlot ? activeSlot.width + 2 * padX : 16;
  const totalBoxHeight = activeSlot ? activeSlot.height + 2 * padY : 9;
  const slotAspectRatio = totalBoxWidth / totalBoxHeight;
  const videoLeftPct = activeSlot ? (padX / totalBoxWidth) * 100 : 0;
  const videoTopPct = activeSlot ? (padY / totalBoxHeight) * 100 : 0;
  const videoWidthPct = activeSlot ? (activeSlot.width / totalBoxWidth) * 100 : 100;
  const videoHeightPct = activeSlot ? (activeSlot.height / totalBoxHeight) * 100 : 100;
  const videoRadius = activeSlot?.radius ? Math.min(24, activeSlot.radius * 1.5) : 16;

  const isCameraFramed = syncState.screen === 'CAMERA' && activeSlot !== null;

  // Bind primary camera stream to framed slot video without re-binding on every render
  useEffect(() => {
    if (isCameraFramed && !yieldedToController && framedVideoRef.current && videoRef.current?.srcObject) {
      if (framedVideoRef.current.srcObject !== videoRef.current.srcObject) {
        framedVideoRef.current.srcObject = videoRef.current.srcObject;
      }
    }
  }, [isCameraFramed, selectedCameraId, yieldedToController]);

  const activeTheme = syncState.theme || theme;

  return (
    <div data-theme={activeTheme} className="relative w-screen h-screen bg-neutral-950 overflow-hidden select-none flex items-center justify-center">
      {/* 1. Full-Screen Live Camera Mirror when not in CAMERA slot-framing mode */}
      {!yieldedToController ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={
            isCameraFramed
              ? 'hidden'
              : `w-full h-full object-cover ${syncState.mirror !== false ? 'scale-x-[-1]' : ''}`
          }
        />
      ) : (
        !isCameraFramed && syncState.relayFrameDataUrl && (
          <img
            src={syncState.relayFrameDataUrl}
            alt=""
            className="w-full h-full object-cover"
          />
        )
      )}

      {/* 1.5 Framed Live Slot View on TV during CAMERA — exact 1:1 aspect ratio with Control Viewfinder */}
      {isCameraFramed && activeSlot && (
        <div
          className={`relative w-screen h-screen bg-black flex items-center justify-center p-2 overflow-hidden ${
            parsedSlots.length > 0 ? 'pr-[280px] lg:pr-[340px]' : ''
          }`}
        >
          <div
            className="relative rounded-3xl overflow-hidden shadow-2xl border-4 border-white bg-black flex items-center justify-center"
            style={{
              aspectRatio: `${slotAspectRatio}`,
              height: '100%',
              maxHeight: '100%',
              maxWidth: '100%'
            }}
          >
            {/* Live Video inside the exact active slot cutout */}
            <div
              className="absolute overflow-hidden"
              style={{
                left: `${videoLeftPct}%`,
                top: `${videoTopPct}%`,
                width: `${videoWidthPct}%`,
                height: `${videoHeightPct}%`,
                borderRadius: `${videoRadius}px`
              }}
            >
              {!yieldedToController ? (
                <video
                  ref={framedVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${syncState.mirror !== false ? 'scale-x-[-1]' : ''}`}
                />
              ) : (
                syncState.relayFrameDataUrl && (
                  <img
                    src={syncState.relayFrameDataUrl}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                )
              )}
            </div>

            {/* Live Transparent Template Frame Overlay using exact same SVG viewBox */}
            {(syncState.templateOverlayUrl || syncState.templateThumbnailUrl) && (
              <div className="absolute inset-0 pointer-events-none z-10">
                <svg
                  viewBox={`${activeSlot.x - padX} ${activeSlot.y - padY} ${totalBoxWidth} ${totalBoxHeight}`}
                  className="w-full h-full"
                  preserveAspectRatio="none"
                >
                  <image
                    href={syncState.templateOverlayUrl || syncState.templateThumbnailUrl}
                    width={canvasW}
                    height={canvasH}
                  />
                </svg>
              </div>
            )}

            {/* Exact Framing Corner Guidelines */}
            <div
              className="absolute pointer-events-none border border-white/30 z-20"
              style={{
                left: `${videoLeftPct}%`,
                top: `${videoTopPct}%`,
                width: `${videoWidthPct}%`,
                height: `${videoHeightPct}%`,
                borderRadius: `${videoRadius}px`
              }}
            >
              <div className="absolute top-2 left-2 w-4 h-4 border-t-2 border-l-2 border-white/80" />
              <div className="absolute top-2 right-2 w-4 h-4 border-t-2 border-r-2 border-white/80" />
              <div className="absolute bottom-2 left-2 w-4 h-4 border-b-2 border-l-2 border-white/80" />
              <div className="absolute bottom-2 right-2 w-4 h-4 border-b-2 border-r-2 border-white/80" />
            </div>
          </div>
        </div>
      )}

      {/* 2. White Flash Effect */}
      {syncState.flash && (
        <div className="absolute inset-0 bg-white z-50 animate-flash pointer-events-none" />
      )}

      {/* 3. Ultra-Minimal Top Bar (Brand Logo & Shot Counter only) */}
      <div className="absolute top-3 inset-x-4 flex items-center justify-between z-40 pointer-events-none">
        <div className="bg-white/95 px-3.5 py-1.5 rounded-2xl shadow-md border border-neutral-200/80 flex items-center">
          <img
            src="/logos/logo_ischool_x_mobilib.png"
            alt={t.appName}
            className="h-7 w-auto object-contain"
          />
        </div>

        <div className="flex items-center gap-2 pointer-events-auto">
          {syncState.screen === 'CAMERA' && syncState.totalShots && (
            <div className="px-3 py-1 rounded-full bg-ischool-600 text-white font-black text-xs flex items-center gap-1.5">
              <Camera className="w-3.5 h-3.5" />
              <span>
                {syncState.currentShot || 1} / {syncState.totalShots}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* 4. Pure Frame Preview during TEMPLATE_SELECT (No background box) */}
      {syncState.screen === 'TEMPLATE_SELECT' && syncState.templateThumbnailUrl && (
        <div className="absolute right-5 top-14 z-20 animate-pop pointer-events-none">
          <img
            src={syncState.templateThumbnailUrl}
            alt={syncState.templateName || ''}
            className="w-64 h-80 object-contain drop-shadow-[0_10px_25px_rgba(0,0,0,0.75)]"
          />
        </div>
      )}

      {/* 5. Live Frame Slot Simulation during CAMERA (Real Template Overlay) */}
      {syncState.screen === 'CAMERA' && parsedSlots.length > 0 && (
        <div className="absolute right-5 top-14 z-20 animate-pop pointer-events-none">
          <div
            className="relative overflow-hidden drop-shadow-[0_10px_25px_rgba(0,0,0,0.75)]"
            style={{
              aspectRatio: `${canvasW} / ${canvasH}`,
              height: 'min(48vh, 420px)'
            }}
          >
            {parsedSlots.map((slot, i) => {
              const shotIdx = slot.shotIndex !== undefined ? slot.shotIndex : i;
              const capturedUrl = syncState.capturedPhotoUrls?.[shotIdx];
              const isCurrent = shotIdx === activeShotIdx;

              return (
                <div
                  key={i}
                  className={`absolute overflow-hidden flex items-center justify-center transition-all ${
                    isCurrent
                      ? 'ring-2 ring-ischool-500 bg-ischool-500/30 animate-pulse'
                      : 'bg-black/30'
                  }`}
                  style={{
                    left: `${(slot.x / canvasW) * 100}%`,
                    top: `${(slot.y / canvasH) * 100}%`,
                    width: `${(slot.width / canvasW) * 100}%`,
                    height: `${(slot.height / canvasH) * 100}%`,
                    borderRadius: slot.radius ? `${slot.radius * 0.25}px` : 0
                  }}
                >
                  {capturedUrl ? (
                    <img
                      src={capturedUrl}
                      alt={`Slot ${i + 1}`}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-[11px] font-black text-white drop-shadow">
                      {shotIdx + 1}
                    </span>
                  )}
                </div>
              );
            })}

            {/* Real Template Frame Image Overlay (transparent PNG) */}
            {(syncState.templateOverlayUrl || syncState.templateThumbnailUrl) && (
              <img
                src={syncState.templateOverlayUrl || syncState.templateThumbnailUrl}
                alt=""
                className="absolute inset-0 w-full h-full object-contain pointer-events-none z-10"
              />
            )}
          </div>
        </div>
      )}

      {/* 5.5 Composing / Loading Overlay */}
      {syncState.isComposing && (
        <div className="absolute inset-0 z-40 bg-black/75 backdrop-blur-md flex flex-col items-center justify-center gap-5 animate-pop">
          <div className="w-20 h-20 rounded-full border-4 border-white/20 border-t-ischool-500 animate-spin" />
          <p className="text-3xl font-black text-white tracking-wide">
            {t.loading}
          </p>
        </div>
      )}

      {/* 6. Center Giant Countdown */}
      {syncState.countdown !== null &&
        syncState.countdown !== undefined &&
        syncState.countdown > 0 && (
          <div className="absolute inset-0 flex flex-col items-center justify-center z-30 pointer-events-none">
            <div
              className={`text-[13rem] leading-none font-black text-white animate-pop ${
                activeTheme === 'christmas'
                  ? 'drop-shadow-[0_12px_40px_rgba(185,28,28,0.95)]'
                  : activeTheme === 'graduation'
                  ? 'drop-shadow-[0_12px_40px_rgba(167,139,250,0.95)]'
                  : 'drop-shadow-[0_12px_40px_rgba(249,115,22,0.95)]'
              }`}
            >
              {syncState.countdown}
            </div>
            <p className="text-2xl font-extrabold text-amber-200 bg-black/45 backdrop-blur-md px-6 py-2 rounded-full border border-white/15 mt-3">
              {syncState.countdown <= 1 ? t.tvSmile : t.tvGetReady}
            </p>
          </div>
        )}

      {/* 7. Result, Boomerang GIF & QR Code Overlay */}
      {showResultOverlay && (
        <div className="absolute inset-0 z-30 bg-black/80 flex items-center justify-center p-6 animate-pop">
          <div className="max-w-7xl w-full flex flex-col lg:flex-row items-center justify-center gap-5 px-4">
            {syncState.finalPhotoJpgUrl && (
              <div className="min-w-0 bg-white p-3 rounded-3xl max-h-[75vh] flex items-center justify-center border-2 border-neutral-200">
                <img
                  src={syncState.finalPhotoJpgUrl}
                  alt={t.previewTitle}
                  className="max-h-[70vh] max-w-[35vw] object-contain rounded-2xl"
                />
              </div>
            )}

            {(syncState.finalPhotoVideoUrl || syncState.finalPhotoGifUrl) && (
              <div className="min-w-0 relative bg-white p-3 rounded-3xl max-h-[75vh] flex flex-col items-center justify-center border-2 border-ischool-500">
                <div className="relative rounded-2xl overflow-hidden bg-black flex items-center justify-center">
                  {syncState.finalPhotoVideoUrl ? (
                    <video
                      src={syncState.finalPhotoVideoUrl}
                      autoPlay
                      loop
                      muted
                      playsInline
                      className="max-h-[58vh] max-w-[26vw] object-contain"
                    />
                  ) : (
                    <img
                      src={syncState.finalPhotoGifUrl}
                      alt={t.gifCardTitle}
                      className="max-h-[58vh] max-w-[26vw] object-contain"
                    />
                  )}
                  <span className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-ischool-600 text-white text-xs font-black">
                    {syncState.finalPhotoVideoUrl ? t.videoLiveTag : t.gifLoopTag}
                  </span>
                </div>
                <span className="text-sm font-black text-neutral-900 mt-2">
                  {syncState.finalPhotoVideoUrl ? t.videoCardTitle : t.gifCardTitle}
                </span>
              </div>
            )}

            {syncState.qrDataUrl && (
              <div className="flex-shrink-0 w-72 xl:w-80 bg-white p-6 rounded-3xl text-center flex flex-col items-center border-4 border-ischool-600">
                <div className="p-2.5 rounded-2xl bg-ischool-50 text-ischool-600 mb-2">
                  <QrCode className="w-7 h-7" />
                </div>
                <h3 className="text-xl font-black text-neutral-900 mb-3 leading-snug">
                  {t.tvScanQr}
                </h3>
                <img
                  src={syncState.qrDataUrl}
                  alt={t.mobileDownloadTitle}
                  className="w-56 h-56 flex-shrink-0 object-contain rounded-2xl border border-neutral-200 p-2"
                />
              </div>
            )}
          </div>
        </div>
      )}

    </div>
  );
};
