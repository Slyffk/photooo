import React from 'react';
import { Shield, RotateCcw, Tv, Palette, Snowflake, GraduationCap } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import { useKiosk } from '../../context/KioskContext';
import { useAdmin } from '../../context/AdminContext';
import { LanguageToggle } from './LanguageToggle';

export const KioskHeader: React.FC = () => {
  const { t } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const { screen, session, resetToHome } = useKiosk();
  const { setIsAdminOpen } = useAdmin();

  const themeLabel =
    theme === 'christmas'
      ? t.themeChristmas
      : theme === 'graduation'
      ? t.themeGraduation
      : theme === 'paper'
      ? t.themePaper
      : t.themeIschool;

  return (
    <header className="w-full px-8 py-5 flex items-center justify-between select-none z-20">
      {/* Brand logo & tagline */}
      <div className="flex items-center gap-3">
        <div className="paper-card px-3 py-1.5 rounded-2xl bg-white border border-neutral-200 flex items-center justify-center">
          <img
            src="/logos/logo_ischool_x_mobilib.png"
            alt={t.appName}
            className="h-9 w-auto object-contain"
          />
        </div>
        <div className="hidden sm:block">
          <p className="text-xs font-semibold text-neutral-600">
            {t.headerTagline}
          </p>
        </div>
      </div>

      {/* Center status / Session info */}
      {session && screen !== 'HOME' && (
        <div className="paper-card flex items-center gap-3 px-5 py-2 rounded-2xl bg-white border border-neutral-200">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
          <span className="text-xs font-bold text-neutral-500">{t.sessionLabel}:</span>
          <span className="text-sm font-extrabold text-neutral-900">
            {session.session_code}
          </span>
        </div>
      )}

      {/* Right controls */}
      <div className="flex items-center gap-3">
        {screen !== 'HOME' && screen !== 'COMPLETE' && (
          <button
            onClick={resetToHome}
            className="paper-card flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-white hover:bg-neutral-50 text-neutral-600 hover:text-neutral-900 border border-neutral-200 text-sm font-semibold transition-colors cursor-pointer active:scale-95"
            title={t.cancel}
            aria-label={t.cancel}
          >
            <RotateCcw className="w-4 h-4" />
            <span className="hidden sm:inline">{t.cancel}</span>
          </button>
        )}

        <button
          onClick={toggleTheme}
          className="paper-card flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-white hover:bg-neutral-50 text-neutral-700 border border-neutral-200 text-xs font-bold transition-colors cursor-pointer active:scale-95"
          title={themeLabel}
          aria-label={themeLabel}
        >
          {theme === 'christmas' ? (
            <Snowflake className="w-4 h-4 text-sky-600" />
          ) : theme === 'graduation' ? (
            <GraduationCap className="w-4 h-4 text-violet-500" />
          ) : (
            <Palette className="w-4 h-4 text-ischool-600" />
          )}
          <span className="hidden lg:inline">{themeLabel}</span>
        </button>

        <button
          onClick={() => window.open('/display', 'iSchoolCustomerDisplay', 'width=1280,height=720')}
          className="paper-card flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-ischool-50 hover:bg-ischool-100 text-ischool-700 border border-ischool-200 text-sm font-bold transition-colors cursor-pointer active:scale-95"
          title={t.openTvDisplay}
          aria-label={t.openTvDisplay}
        >
          <Tv className="w-4 h-4" />
          <span className="hidden md:inline">{t.openTvDisplay}</span>
        </button>

        <LanguageToggle />

        {/* Discreet Admin Login Gear */}
        <button
          onClick={() => setIsAdminOpen(true)}
          className="paper-card p-3 rounded-2xl bg-white hover:bg-neutral-50 text-neutral-500 hover:text-neutral-900 border border-neutral-200 transition-colors cursor-pointer active:scale-95"
          title={t.admin}
          aria-label={t.admin}
        >
          <Shield className="w-5 h-5" />
        </button>
      </div>
    </header>
  );
};
