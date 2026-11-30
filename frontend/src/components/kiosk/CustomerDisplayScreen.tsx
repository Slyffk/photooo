import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, Camera, QrCode, RefreshCw } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { CameraAdapter, type VideoDeviceInfo } from '../../services/cameraAdapter';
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
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const framedVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraRef = useRef<CameraAdapter | null>(null);

  const [cameras, setCameras] = useState<VideoDeviceInfo[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [syncState, setSyncState] = useState<DisplaySyncState>({
    screen: 'HOME',
    countdown: null,
    flash: false
  });

  // Start Live Camera Mirror on mount
  useEffect(() => {
    const adapter = new CameraAdapter();
    cameraRef.current = adapter;

    const initCamera = async () => {
      if (!videoRef.current) return;
      const devices = await adapter.listVideoDevices();
      setCameras(devices);

      // Prefer physical webcam/camera over closed OBS virtual camera
      const physicalCam = devices.find((d) => !d.label.toLowerCase().includes('obs'));
      const preferredId = physicalCam?.deviceId || devices[0]?.deviceId || '';
      setSelectedCameraId(preferredId);

      await adapter.startStream(videoRef.current, preferredId || undefined, 1280, 720);
    };

    initCamera();

    return () => {
      adapter.stopStream();
    };
  }, []);

  const handleSwitchCamera = async () => {
    if (!cameraRef.current || !videoRef.current || cameras.length <= 1) return;
    const currentIdx = cameras.findIndex((c) => c.deviceId === selectedCameraId);
    const nextIdx = (currentIdx + 1) % cameras.length;
    const nextCam = cameras[nextIdx];
    setSelectedCameraId(nextCam.deviceId);
    await cameraRef.current.startStream(videoRef.current, nextCam.deviceId, 1280, 720);
  };

  // Subscribe to Laptop Controller updates
  useEffect(() => {
    const unsubscribe = displaySync.subscribe((incoming) => {
      if (incoming.language) {
        setLanguage(incoming.language);
      }
      setSyncState((prev) => ({
        ...prev,
        ...incoming
      }));
    });

    return () => unsubscribe();
  }, [setLanguage]);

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
    (syncState.finalPhotoJpgUrl || syncState.finalPhotoGifUrl);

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

  const isCameraFramed = syncState.screen === 'CAMERA' && activeSlot !== null;

  // Bind primary camera stream to framed slot video without re-binding on every render
  useEffect(() => {
    if (isCameraFramed && framedVideoRef.current && videoRef.current?.srcObject) {
      if (framedVideoRef.current.srcObject !== videoRef.current.srcObject) {
        framedVideoRef.current.srcObject = videoRef.current.srcObject;
      }
    }
  }, [isCameraFramed, selectedCameraId]);

  return (
    <div className="relative w-screen h-screen bg-neutral-950 overflow-hidden select-none flex items-center justify-center">
      {/* 1. Full-Screen Live Camera Mirror (hidden when framed slot view is active) */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={
          isCameraFramed
            ? 'hidden'
            : 'w-full h-full object-cover scale-x-[-1]'
        }
      />

      {/* 1.5 Framed Live Slot View on TV during CAMERA (Full-Screen, no black bars) */}
      {isCameraFramed && activeSlot && (
        <div className="relative w-screen h-screen overflow-hidden bg-neutral-900">
          {/* Live Video inside the active slot */}
          <div
            className="absolute overflow-hidden"
            style={{
              left: `${(padX / totalBoxWidth) * 100}%`,
              top: `${(padY / totalBoxHeight) * 100}%`,
              width: `${(activeSlot.width / totalBoxWidth) * 100}%`,
              height: `${(activeSlot.height / totalBoxHeight) * 100}%`,
              borderRadius: activeSlot.radius ? `${activeSlot.radius * 0.5}px` : 0
            }}
          >
            <video
              ref={framedVideoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover scale-x-[-1]"
            />
          </div>

          {/* Template Frame Overlay zoomed to active slot */}
          {(syncState.templateOverlayUrl || syncState.templateThumbnailUrl) && (
            <img
              src={syncState.templateOverlayUrl || syncState.templateThumbnailUrl}
              alt=""
              className="absolute pointer-events-none z-10 max-w-none"
              style={{
                left: `${-((activeSlot.x - padX) / totalBoxWidth) * 100}%`,
                top: `${-((activeSlot.y - padY) / totalBoxHeight) * 100}%`,
                width: `${(canvasW / totalBoxWidth) * 100}%`,
                height: `${(canvasH / totalBoxHeight) * 100}%`
              }}
            />
          )}
        </div>
      )}

      {/* 2. White Flash Effect */}
      {syncState.flash && (
        <div className="absolute inset-0 bg-white z-50 animate-flash pointer-events-none" />
      )}

      {/* 3. Ultra-Minimal Top Bar (Non-blocking) */}
      <div className="absolute top-3 inset-x-4 flex items-center justify-between z-20 pointer-events-none">
        <div className="flex items-center gap-2 bg-black/55 px-3 py-1.5 rounded-full border border-white/15">
          <div className="w-6 h-6 rounded-full bg-ischool-600 text-white flex items-center justify-center">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <span className="text-xs font-black text-white tracking-wide">
            {t.appName}
          </span>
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

          {cameras.length > 1 && (
            <button
              onClick={handleSwitchCamera}
              className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/55 hover:bg-black/75 border border-white/15 text-white text-xs font-bold transition-colors cursor-pointer active:scale-95"
              title={t.switchCamera}
              aria-label={t.switchCamera}
            >
              <RefreshCw className="w-3 h-3" />
              <span>{t.switchCamera}</span>
            </button>
          )}

          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/55 border border-white/15 text-white text-xs font-black">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span>{t.tvLiveMirror}</span>
          </div>
        </div>
      </div>

      {/* 4. Pure Frame Preview during TEMPLATE_SELECT (No background box) */}
      {syncState.screen === 'TEMPLATE_SELECT' && syncState.templateThumbnailUrl && (
        <div className="absolute right-5 top-14 z-20 animate-pop pointer-events-none">
          <img
            src={syncState.templateThumbnailUrl}
            alt={syncState.templateName || ''}
            className="w-44 h-60 object-contain drop-shadow-[0_10px_25px_rgba(0,0,0,0.75)]"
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
              height: '260px'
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
            <div className="text-[13rem] leading-none font-black text-white drop-shadow-[0_12px_40px_rgba(249,115,22,0.95)] animate-pop">
              {syncState.countdown}
            </div>
            <p className="text-2xl font-extrabold text-amber-200 bg-black/45 backdrop-blur-md px-6 py-2 rounded-full border border-white/15 mt-3">
              {syncState.countdown <= 1 ? t.tvSmile : t.tvGetReady}
            </p>
          </div>
        )}

      {/* 7. Result & QR Code Overlay (Final Preview / Print & Download) */}
      {showResultOverlay && (
        <div className="absolute inset-0 z-30 bg-black/75 backdrop-blur-md flex items-center justify-center p-10 animate-pop">
          <div className="max-w-5xl w-full flex flex-col md:flex-row items-center justify-center gap-10">
            {syncState.finalPhotoJpgUrl && (
              <div className="bg-white p-3 rounded-3xl shadow-2xl max-h-[75vh] flex items-center justify-center">
                <img
                  src={syncState.finalPhotoJpgUrl}
                  alt={t.previewTitle}
                  className="max-h-[70vh] object-contain rounded-2xl"
                />
              </div>
            )}

            {syncState.qrDataUrl && (
              <div className="bg-white p-8 rounded-3xl shadow-2xl text-center flex flex-col items-center max-w-sm border-4 border-ischool-500">
                <div className="p-3 rounded-2xl bg-ischool-50 text-ischool-600 mb-3">
                  <QrCode className="w-8 h-8" />
                </div>
                <h3 className="text-2xl font-black text-neutral-900 mb-4">
                  {t.tvScanQr}
                </h3>
                <img
                  src={syncState.qrDataUrl}
                  alt={t.mobileDownloadTitle}
                  className="w-60 h-60 object-contain rounded-2xl border border-neutral-200 p-2"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* 8. Compact Bottom Pill (Minimal, Non-blocking) */}
      {!showResultOverlay && syncState.screen === 'HOME' && (
        <div className="absolute bottom-3 inset-x-4 flex items-center justify-center z-20 pointer-events-none">
          <div className="bg-black/45 backdrop-blur-md px-5 py-2 rounded-full border border-white/10 text-center">
            <span className="text-sm font-bold text-white">
              {t.tvWelcomeTitle}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
