import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LogOut, Camera, Receipt, Shield, Palette, Snowflake, Sparkles } from 'lucide-react';
import { locales, type Lang } from './locales';
import { queueApi } from './services/queueApi';
import { PinGate } from './components/PinGate';
import { CashierView } from './components/CashierView';
import { BoothView } from './components/BoothView';
import { AdminView } from './components/AdminView';
import type { EventItem, PricingConfig, QueueItem, QueueSummary, StaffRole, TemplateOption } from './types';

const STORAGE_PIN_KEY = 'photobooth_queue_saved_pin';

type QueueTheme = 'ischool' | 'graduation' | 'christmas' | 'paper';
const QUEUE_THEME_STORAGE_KEY = 'queue_system_theme_v1';
const THEME_ORDER: QueueTheme[] = ['ischool', 'graduation', 'christmas', 'paper'];

export const App: React.FC = () => {
  const [lang, setLang] = useState<Lang>('th');
  const [theme, setTheme] = useState<QueueTheme>(() => {
    try {
      const saved = localStorage.getItem(QUEUE_THEME_STORAGE_KEY) as QueueTheme | null;
      if (saved && THEME_ORDER.includes(saved)) return saved;
    } catch {
      // Ignore storage errors
    }
    return 'ischool';
  });
  const [pin, setPin] = useState<string>('');
  const [role, setRole] = useState<StaffRole | null>(null);
  const [pricing, setPricing] = useState<PricingConfig>({
    firstSheetPrice: 50,
    extraSheetPrice: 50,
    followDiscount: 10
  });
  const [templates, setTemplates] = useState<TemplateOption[]>([]);
  const [activeEvent, setActiveEvent] = useState<EventItem | undefined>(undefined);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [queues, setQueues] = useState<QueueItem[]>([]);
  const [summary, setSummary] = useState<QueueSummary>({
    waiting: 0,
    shooting: 0,
    completed: 0,
    cancelled: 0,
    totalAmount: 0
  });
  const [refreshing, setRefreshing] = useState(false);
  const refreshingRef = useRef(false);

  const t = locales[lang];

  useEffect(() => {
    let cancelled = false;
    const savedPin = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_PIN_KEY) : '';
    if (!savedPin) return;
    queueApi
      .verifyPin(savedPin)
      .then((res) => {
        if (cancelled) return;
        setPin(savedPin);
        setRole(res.role);
        setPricing(res.pricing);
        setTemplates(res.templates);
        if (res.activeEvent) setActiveEvent(res.activeEvent);
        if (res.events) setEvents(res.events);
      })
      .catch(() => {
        if (!cancelled && typeof localStorage !== 'undefined') localStorage.removeItem(STORAGE_PIN_KEY);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(QUEUE_THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const toggleTheme = () => {
    const next = THEME_ORDER[(THEME_ORDER.indexOf(theme) + 1) % THEME_ORDER.length];
    setTheme(next);
  };

  const themeLabel =
    theme === 'graduation'
      ? t.themeGraduation
      : theme === 'christmas'
      ? t.themeChristmas
      : theme === 'paper'
      ? t.themePaper
      : t.themeIschool;

  const loadQueues = useCallback(async (activePin: string) => {
    if (!activePin || refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    try {
      const res = await queueApi.listQueues(activePin);
      setQueues(res.queues);
      setSummary(res.summary);
      setPricing(res.pricing);
      setTemplates(res.templates);
      if (res.activeEvent) setActiveEvent(res.activeEvent);
      if (res.events) setEvents(res.events);
    } catch {
      // Keep last synced snapshot if temporary 4G drop occurs
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!pin || !role) return;
    loadQueues(pin);
    // Poll automatically only on Booth station to avoid hitting Apps Script rate limits while Cashier fills forms
    if (role !== 'booth') return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadQueues(pin);
      }
    }, 8000);
    return () => window.clearInterval(id);
  }, [pin, role, loadQueues]);

  const handleLogout = () => {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STORAGE_PIN_KEY);
    }
    setPin('');
    setRole(null);
    setQueues([]);
    setTemplates([]);
    setActiveEvent(undefined);
    setEvents([]);
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Compact Header */}
      <header className="bg-white border-b border-orange-200 px-4 py-3 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-brand-600 text-white flex items-center justify-center flex-shrink-0">
              {role === 'admin' ? (
                <Shield className="w-5 h-5" />
              ) : role === 'booth' ? (
                <Camera className="w-5 h-5" />
              ) : (
                <Receipt className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="font-extrabold text-slate-900 text-base leading-tight truncate">
                {t.appTitle}
              </div>
              <div className="text-xs font-bold text-brand-700 truncate">
                {role === 'admin'
                  ? t.adminRoleLabel
                  : role === 'cashier'
                  ? t.cashierRoleLabel
                  : role === 'booth'
                  ? t.boothRoleLabel
                  : t.appSubtitle}
                {role && activeEvent ? ` · ${t.activeEventPrefix} ${activeEvent.eventName}` : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              title={themeLabel}
              aria-label={themeLabel}
              className="min-h-[40px] px-3 rounded-xl bg-brand-50 hover:bg-brand-100 border border-brand-200 text-brand-700 text-xs font-extrabold flex items-center gap-1.5 transition active:scale-95"
            >
              {theme === 'graduation' ? (
                <Sparkles className="w-4 h-4" />
              ) : theme === 'christmas' ? (
                <Snowflake className="w-4 h-4" />
              ) : (
                <Palette className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">{themeLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => setLang((l) => (l === 'th' ? 'en' : 'th'))}
              className="min-h-[40px] px-3 rounded-xl bg-slate-100 text-slate-700 text-xs font-extrabold"
            >
              {lang === 'th' ? 'EN' : 'ไทย'}
            </button>
            {role && (
              <button
                type="button"
                onClick={handleLogout}
                className="min-h-[40px] px-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-extrabold flex items-center gap-1.5"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">{t.logout}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {!role ? (
        <PinGate
          lang={lang}
          onAuthenticated={(auth) => {
            if (typeof localStorage !== 'undefined') {
              localStorage.setItem(STORAGE_PIN_KEY, auth.pin);
            }
            setPin(auth.pin);
            setRole(auth.role);
            setPricing(auth.pricing);
            setTemplates(auth.templates);
            setActiveEvent(auth.activeEvent);
            setEvents(auth.events || []);
          }}
        />
      ) : role === 'admin' ? (
        <AdminView
          lang={lang}
          pin={pin}
          pricing={pricing}
          templates={templates}
          activeEvent={activeEvent}
          events={events}
          onPricingUpdated={(nextPricing, nextActive, nextEvents) => {
            setPricing(nextPricing);
            if (nextActive) setActiveEvent(nextActive);
            if (nextEvents) setEvents(nextEvents);
          }}
          onTemplatesUpdated={setTemplates}
          onEventsUpdated={(nextActive, nextEvents, nextPricing, nextTemplates, nextQueues, nextSummary) => {
            setActiveEvent(nextActive);
            setEvents(nextEvents);
            setPricing(nextPricing);
            if (nextTemplates) setTemplates(nextTemplates);
            if (nextQueues) setQueues(nextQueues);
            if (nextSummary) setSummary(nextSummary);
          }}
        />
      ) : role === 'cashier' ? (
        <CashierView
          lang={lang}
          pin={pin}
          pricing={pricing}
          templates={templates}
          queues={queues}
          onQueueCreated={(item) => {
            setQueues((prev) => [...prev, item]);
            loadQueues(pin);
          }}
          onRefresh={() => loadQueues(pin)}
          refreshing={refreshing}
        />
      ) : (
        <BoothView
          lang={lang}
          pin={pin}
          templates={templates}
          queues={queues}
          summary={summary}
          onQueueUpdated={setQueues}
          onRefresh={() => loadQueues(pin)}
          refreshing={refreshing}
        />
      )}
    </div>
  );
};
