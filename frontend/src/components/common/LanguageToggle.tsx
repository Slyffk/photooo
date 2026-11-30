import React from 'react';
import { useLanguage } from '../../context/LanguageContext';

export const LanguageToggle: React.FC = () => {
  const { language, setLanguage } = useLanguage();

  return (
    <div className="paper-card inline-flex items-center bg-white p-1.5 rounded-2xl border border-neutral-200">
      <button
        onClick={() => setLanguage('th')}
        aria-label="Switch to Thai"
        className={`px-4 py-2 rounded-xl text-sm font-bold transition-colors duration-150 cursor-pointer ${
          language === 'th'
            ? 'bg-ischool-600 text-white'
            : 'text-neutral-600 hover:text-neutral-900'
        }`}
      >
        ไทย
      </button>
      <button
        onClick={() => setLanguage('en')}
        aria-label="Switch to English"
        className={`px-4 py-2 rounded-xl text-sm font-bold transition-colors duration-150 cursor-pointer ${
          language === 'en'
            ? 'bg-ischool-600 text-white'
            : 'text-neutral-600 hover:text-neutral-900'
        }`}
      >
        EN
      </button>
    </div>
  );
};
