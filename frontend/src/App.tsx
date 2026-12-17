import React from 'react';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { KioskProvider, useKiosk } from './context/KioskContext';
import { AdminProvider } from './context/AdminContext';
import { displaySync } from './services/displaySync';
import { KioskHeader } from './components/common/KioskHeader';
import { HomeScreen } from './components/kiosk/HomeScreen';
import { ModeSelectionScreen } from './components/kiosk/ModeSelectionScreen';
import { TemplateSelectionScreen } from './components/kiosk/TemplateSelectionScreen';
import { CameraCaptureScreen } from './components/kiosk/CameraCaptureScreen';
import { FinalPreviewScreen } from './components/kiosk/FinalPreviewScreen';
import { PrintAndDownloadScreen } from './components/kiosk/PrintAndDownloadScreen';
import { SessionCompleteScreen } from './components/kiosk/SessionCompleteScreen';
import { CustomerDisplayScreen } from './components/kiosk/CustomerDisplayScreen';
import { AdminLoginModal } from './components/admin/AdminLoginModal';
import { AdminLayout } from './components/admin/AdminLayout';
import { AlertCircle, X, Snowflake, Sparkles } from 'lucide-react';

const WINTER_FLAKES = Array.from({ length: 16 }, (_, i) => ({
  left: `${(i * 6.3 + (i % 3) * 1.5) % 98}%`,
  duration: `${8 + (i % 5) * 2.2}s`,
  delay: `${-(i * 1.1)}s`,
  size: 12 + (i % 4) * 4
}));

const KioskApp: React.FC = () => {
  const { screen, error, setError, template, finalPhoto, capturedPhotos, isLoading, syncProgress, skipCameraSync, composeFinalPhoto } = useKiosk();
  const { language, t } = useLanguage();
  const { theme } = useTheme();

  React.useEffect(() => {
    const photoUrls = capturedPhotos.map(
      (p) => p.dataUrl || (p.file_path ? `/storage/sessions/${p.session_id}/captured/${p.original_filename}` : '')
    );

    displaySync.broadcast({
      screen,
      language,
      templateName: language === 'th' ? template?.name_th : template?.name_en,
      templateThumbnailUrl: template?.thumbnail_url,
      templateOverlayUrl: template?.overlay_url || template?.thumbnail_url,
      templateSlotsJson: template?.photo_slots_json,
      canvasWidth: template?.canvas_width,
      canvasHeight: template?.canvas_height,
      capturedPhotoUrls: photoUrls,
      finalPhotoJpgUrl: finalPhoto?.jpgUrl,
      finalPhotoGifUrl: finalPhoto?.gifUrl,
      finalPhotoVideoUrl: finalPhoto?.videoUrl,
      isComposing: isLoading && screen === 'CAMERA',
      countdown: null,
      flash: false,
      theme
    });
  }, [screen, language, template, finalPhoto, capturedPhotos, isLoading, theme]);

  return (
    <div
      data-theme={theme}
      className={`relative w-screen h-screen flex flex-col overflow-hidden font-sans transition-colors duration-200 ${
        theme === 'christmas'
          ? 'theme-christmas-bg'
          : theme === 'graduation'
          ? 'theme-graduation-bg'
          : theme === 'paper'
          ? 'theme-paper-bg'
          : 'bg-ischool-50'
      }`}
    >
      {/* Subtle CSS Winter Snowfall behind cards (disabled during active camera framing) */}
      {theme === 'christmas' && screen !== 'CAMERA' && (
        <div aria-hidden="true" className="absolute inset-0 pointer-events-none overflow-hidden z-0">
          {WINTER_FLAKES.map((flake, idx) => (
            <Snowflake
              key={idx}
              className="winter-flake text-sky-200/80"
              style={{
                left: flake.left,
                width: `${flake.size}px`,
                height: `${flake.size}px`,
                animationDuration: flake.duration,
                animationDelay: flake.delay
              }}
            />
          ))}
        </div>
      )}

      {/* Subtle Pastel Graduation Sparkles behind cards (disabled during active camera framing) */}
      {theme === 'graduation' && screen !== 'CAMERA' && (
        <div aria-hidden="true" className="absolute inset-0 pointer-events-none overflow-hidden z-0">
          {WINTER_FLAKES.map((flake, idx) => (
            <Sparkles
              key={idx}
              className={`grad-sparkle ${
                idx % 3 === 0
                  ? 'text-violet-300/80'
                  : idx % 3 === 1
                  ? 'text-pink-300/80'
                  : 'text-amber-300/80'
              }`}
              style={{
                left: flake.left,
                width: `${flake.size}px`,
                height: `${flake.size}px`,
                animationDuration: flake.duration,
                animationDelay: flake.delay
              }}
            />
          ))}
        </div>
      )}

      {/* Kiosk Navigation Header */}
      <KioskHeader />

      {/* Global Error Banner */}
      {error && (
        <div className="mx-8 mt-2 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center justify-between shadow-soft z-30 animate-pop">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-5 h-5 text-rose-600 flex-shrink-0" />
            <span>{error}</span>
          </div>
          <div className="flex items-center gap-2">
            {screen === 'CAMERA' && capturedPhotos.length > 0 && !isLoading && (
              <button
                onClick={() => composeFinalPhoto()}
                className="px-3 py-1 rounded-lg bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
              >
                {t.retryCompose}
              </button>
            )}
            <button
              onClick={() => setError(null)}
              className="p-1 rounded-lg hover:bg-rose-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Screen Router */}
      <main className="flex-1 flex flex-col min-h-0 overflow-hidden relative z-10">
        {screen === 'HOME' && <HomeScreen />}
        {screen === 'MODE_SELECT' && <ModeSelectionScreen />}
        {screen === 'TEMPLATE_SELECT' && <TemplateSelectionScreen />}
        {screen === 'CAMERA' && <CameraCaptureScreen />}
        {screen === 'FINAL_PREVIEW' && <FinalPreviewScreen />}
        {screen === 'PRINT_DOWNLOAD' && <PrintAndDownloadScreen />}
        {screen === 'COMPLETE' && <SessionCompleteScreen />}

        {/* Processing / Composing Loading Overlay */}
        {isLoading && screen === 'CAMERA' && (
          <div className="absolute inset-0 z-40 bg-white/95 flex flex-col items-center justify-center gap-4 animate-pop">
            <div className="w-16 h-16 rounded-full border-4 border-ischool-200 border-t-ischool-600 animate-spin" />
            <p className="text-xl font-black text-neutral-900">
              {syncProgress
                ? t.cameraSyncingFullRes
                    .replace('{synced}', String(syncProgress.synced))
                    .replace('{total}', String(syncProgress.total))
                : t.loading}
            </p>
            {syncProgress && (
              <button
                onClick={skipCameraSync}
                className="px-4 py-2 rounded-xl border border-neutral-300 bg-white text-neutral-700 hover:text-neutral-900 text-sm font-bold cursor-pointer active:scale-95"
              >
                {t.cameraUsePreviewNow}
              </button>
            )}
          </div>
        )}
      </main>

      {/* Admin Protected Modals */}
      <AdminLoginModal />
      <AdminLayout />
    </div>
  );
};

export const App: React.FC = () => {
  const isDisplayRoute =
    typeof window !== 'undefined' &&
    (window.location.pathname === '/display' || window.location.search.includes('display=1'));

  return (
    <ThemeProvider>
      <LanguageProvider>
        {isDisplayRoute ? (
          <CustomerDisplayScreen />
        ) : (
          <AdminProvider>
            <KioskProvider>
              <KioskApp />
            </KioskProvider>
          </AdminProvider>
        )}
      </LanguageProvider>
    </ThemeProvider>
  );
};

export default App;
