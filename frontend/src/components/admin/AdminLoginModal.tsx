import React, { useState } from 'react';
import { Lock, User, KeyRound, X, AlertCircle } from 'lucide-react';
import { useAdmin } from '../../context/AdminContext';
import { useLanguage } from '../../context/LanguageContext';
import { TouchButton } from '../common/TouchButton';

export const AdminLoginModal: React.FC = () => {
  const { isAdminOpen, setIsAdminOpen, isAuthenticated, login, error } = useAdmin();
  const { t } = useLanguage();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isAdminOpen || isAuthenticated) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    await login(username, password);
    setIsSubmitting(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="paper-card bg-white rounded-3xl p-8 max-w-md w-full border-2 border-neutral-200 animate-pop relative">
        <button
          onClick={() => setIsAdminOpen(false)}
          aria-label={t.cancel}
          className="absolute top-6 right-6 p-2 rounded-xl text-neutral-400 hover:text-neutral-800 hover:bg-neutral-100 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 rounded-2xl bg-white border border-neutral-200 p-1.5 flex items-center justify-center">
            <img src="/logos/logo_mobilib.png" alt={t.appName} className="w-full h-full object-contain" />
          </div>
          <div>
            <h3 className="text-xl font-black text-neutral-900">
              {t.adminAuthTitle}
            </h3>
            <p className="text-xs font-semibold text-neutral-500">
              {t.adminAuthSubtitle}
            </p>
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-2xl bg-rose-50 text-rose-700 text-xs font-bold border border-rose-200 flex items-center gap-2 mb-4">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <label className="block text-xs font-bold text-neutral-600 mb-1.5">
              {t.adminUsernameLabel}
            </label>
            <div className="relative flex items-center">
              <User className="w-5 h-5 text-neutral-400 absolute left-4 pointer-events-none" />
              <input
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full pl-12 pr-4 py-3.5 rounded-2xl border border-neutral-300 font-bold text-sm focus:outline-none focus:border-ischool-600 bg-neutral-50"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-neutral-600 mb-1.5">
              {t.adminPasswordLabel}
            </label>
            <div className="relative flex items-center">
              <KeyRound className="w-5 h-5 text-neutral-400 absolute left-4 pointer-events-none" />
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-12 pr-4 py-3.5 rounded-2xl border border-neutral-300 font-bold text-sm focus:outline-none focus:border-ischool-600 bg-neutral-50"
              />
            </div>
          </div>

          <TouchButton
            type="submit"
            variant="primary"
            size="lg"
            disabled={isSubmitting}
            className="mt-2 w-full"
          >
            {isSubmitting ? t.adminSigningIn : t.adminSignIn}
          </TouchButton>
        </form>
      </div>
    </div>
  );
};
