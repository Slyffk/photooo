import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  ClipboardList,
  Edit3,
  ExternalLink,
  Heart,
  Image as ImageIcon,
  Minus,
  Phone,
  Plus,
  RefreshCw,
  Scissors,
  Send,
  Square,
  Trash2,
  UserPlus
} from 'lucide-react';
import { locales, translateError, type Lang } from '../locales';
import { calculateOrderPricing, compressSlipImage, queueApi } from '../services/queueApi';
import type {
  CutOption,
  PaymentMethod,
  PricingConfig,
  QueueItem,
  TemplateOption,
  TemplateOrderItem
} from '../types';

interface CashierViewProps {
  lang: Lang;
  pin: string;
  pricing: PricingConfig;
  templates: TemplateOption[];
  queues: QueueItem[];
  onQueueCreated: (item: QueueItem) => void;
  onRefresh: () => void;
  refreshing: boolean;
}

export const CashierView: React.FC<CashierViewProps> = ({
  lang,
  pin,
  pricing,
  templates,
  queues,
  onQueueCreated,
  onRefresh,
  refreshing
}) => {
  const t = locales[lang];
  const [activeTab, setActiveTab] = useState<'form' | 'list'>('form');
  const [step, setStep] = useState<1 | 2>(1);

  // Step 1 fields
  const [customerName, setCustomerName] = useState('');
  const [contact, setContact] = useState('');
  const [selectedItems, setSelectedItems] = useState<TemplateOrderItem[]>(() =>
    templates[0]
      ? [{ templateId: templates[0].templateId, templateName: templates[0].codeName, copies: 1 }]
      : []
  );
  const [cutOption, setCutOption] = useState<CutOption>('cut');

  // Step 2 fields
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('transfer');
  const [isFollowed, setIsFollowed] = useState(false);
  const [customAmountEnabled, setCustomAmountEnabled] = useState(false);
  const [customAmount, setCustomAmount] = useState<string>('');
  const [slipBase64, setSlipBase64] = useState<string>('');
  const [compressingSlip, setCompressingSlip] = useState(false);
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [editingQueue, setEditingQueue] = useState<QueueItem | null>(null);
  const [error, setError] = useState('');
  const [successToast, setSuccessToast] = useState('');

  const resetForm = () => {
    setEditingQueue(null);
    setCustomerName('');
    setContact('');
    setSelectedItems(
      templates[0]
        ? [{ templateId: templates[0].templateId, templateName: templates[0].codeName, copies: 1 }]
        : []
    );
    setCutOption('cut');
    setPaymentMethod('transfer');
    setIsFollowed(false);
    setCustomAmountEnabled(false);
    setCustomAmount('');
    setSlipBase64('');
    setNotes('');
    setStep(1);
  };

  const startEditQueue = (q: QueueItem) => {
    setEditingQueue(q);
    setCustomerName(q.customerName);
    setContact(q.contact || '');
    setSelectedItems(
      q.templateItems?.length
        ? q.templateItems
        : [{ templateId: q.templateId, templateName: q.templateName, copies: q.copies }]
    );
    setCutOption(q.cutOption || 'cut');
    setPaymentMethod(q.paymentMethod || 'transfer');
    setIsFollowed(Boolean(q.isFollowed));
    const isCustom = q.finalAmount !== q.calculatedAmount;
    setCustomAmountEnabled(isCustom);
    setCustomAmount(isCustom ? String(q.finalAmount) : '');
    setSlipBase64('');
    setNotes(q.notes || '');
    setError('');
    setActiveTab('form');
    setStep(1);
  };

  const orderPricing = useMemo(
    () => calculateOrderPricing(selectedItems, paymentMethod, isFollowed, pricing),
    [selectedItems, paymentMethod, isFollowed, pricing]
  );

  const step1BaseAmount = useMemo(
    () => calculateOrderPricing(selectedItems, 'transfer', false, pricing).total,
    [selectedItems, pricing]
  );

  const finalAmount = useMemo(() => {
    if (!customAmountEnabled || customAmount.trim() === '') return orderPricing.total;
    const parsed = Number(customAmount);
    return !isNaN(parsed) && parsed >= 0 ? parsed : orderPricing.total;
  }, [customAmountEnabled, customAmount, orderPricing.total]);

  const templateMap = useMemo(() => {
    const map = new Map<number, TemplateOption>();
    for (const tpl of templates) map.set(tpl.templateId, tpl);
    return map;
  }, [templates]);

  const toggleTemplate = (tpl: TemplateOption) => {
    setSelectedItems((prev) => {
      const exists = prev.some((it) => it.templateId === tpl.templateId);
      if (exists) {
        return prev.filter((it) => it.templateId !== tpl.templateId);
      }
      return [...prev, { templateId: tpl.templateId, templateName: tpl.codeName, copies: 1 }];
    });
  };

  const updateItemCopies = (templateId: number, delta: number) => {
    setSelectedItems((prev) =>
      prev.map((it) =>
        it.templateId === templateId
          ? { ...it, copies: Math.max(1, Math.min(4, it.copies + delta)) }
          : it
      )
    );
  };

  const handleGoStep2 = () => {
    setError('');
    if (!customerName.trim()) {
      setError(translateError(lang, 'invalid_customer_name'));
      return;
    }
    if (selectedItems.length === 0) {
      setError(translateError(lang, 'invalid_template'));
      return;
    }
    setStep(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSlipPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressingSlip(true);
    setError('');
    try {
      const compressed = await compressSlipImage(file);
      setSlipBase64(compressed);
    } catch {
      setError(translateError(lang, 'invalid_file'));
    } finally {
      setCompressingSlip(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || compressingSlip) return;

    const cleanName = customerName.trim();
    if (!cleanName) {
      setError(translateError(lang, 'invalid_customer_name'));
      return;
    }
    if (selectedItems.length === 0) {
      setError(translateError(lang, 'invalid_template'));
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      if (editingQueue) {
        await queueApi.updateQueueDetails(pin, {
          queueId: editingQueue.queueId,
          customerName: cleanName,
          contact: contact.trim(),
          cutOption,
          isFollowed,
          templateItems: selectedItems,
          paymentMethod,
          finalAmount,
          slipBase64: slipBase64 || undefined,
          notes: notes.trim()
        });
        onRefresh();
        setSuccessToast(`อัปเดตคิว ${editingQueue.queueNumber} (${cleanName}) เรียบร้อย!`);
        window.setTimeout(() => setSuccessToast(''), 4000);
        resetForm();
        setActiveTab('list');
      } else {
        const res = await queueApi.createQueue(pin, {
          customerName: cleanName,
          contact: contact.trim(),
          cutOption,
          isFollowed,
          templateItems: selectedItems,
          paymentMethod,
          finalAmount,
          slipBase64: slipBase64 || undefined,
          notes: notes.trim()
        });

        onQueueCreated(res.queue);
        setSuccessToast(
          t.queueCreatedToast
            .replace('{qnum}', res.queue.queueNumber)
            .replace('{name}', res.queue.customerName)
        );
        window.setTimeout(() => setSuccessToast(''), 4000);
        resetForm();
      }
    } catch (err: any) {
      setError(translateError(lang, err?.message || 'network_error'));
    } finally {
      setSubmitting(false);
    }
  };

  const statusBadge = (status: QueueItem['status']) => {
    if (status === 'shooting') return { label: t.statusShooting, cls: 'bg-brand-100 text-brand-800 border-brand-200' };
    if (status === 'completed') return { label: t.statusCompleted, cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
    if (status === 'cancelled') return { label: t.statusCancelled, cls: 'bg-slate-100 text-slate-500 border-slate-200' };
    return { label: t.statusWaiting, cls: 'bg-amber-100 text-amber-800 border-amber-200' };
  };

  return (
    <div className="flex-1 flex flex-col max-w-5xl w-full mx-auto px-3 sm:px-6 pt-3 pb-28 sm:pb-8">
      {/* Segmented Tab Switcher */}
      <div className="grid grid-cols-2 gap-2 bg-white p-1.5 rounded-2xl border border-orange-200 mb-4">
        <button
          type="button"
          onClick={() => setActiveTab('form')}
          className={`min-h-[44px] rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition ${
            activeTab === 'form' ? 'bg-brand-600 text-white' : 'text-slate-600'
          }`}
        >
          <UserPlus className="w-4 h-4" />
          <span>{t.cashierTabForm}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('list')}
          className={`min-h-[44px] rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition ${
            activeTab === 'list' ? 'bg-brand-600 text-white' : 'text-slate-600'
          }`}
        >
          <ClipboardList className="w-4 h-4" />
          <span>{t.cashierTabList.replace('{count}', String(queues.length))}</span>
        </button>
      </div>

      {successToast && (
        <div className="mb-4 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-800 text-sm font-bold flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
          <span>{successToast}</span>
        </div>
      )}

      {error && (
        <div className="mb-4 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-bold">
          {error}
        </div>
      )}

      {activeTab === 'form' ? (
        step === 1 ? (
          <div className="space-y-4">
            <div className="inline-flex items-center px-3 py-1 rounded-full bg-brand-100 text-brand-800 text-xs font-extrabold">
              {t.step1Badge}
            </div>

            {/* Customer Name & Contact */}
            <section className="bg-white rounded-3xl border border-orange-200/80 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-extrabold text-slate-800 mb-1.5">
                  {t.customerNameLabel}
                </label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={t.customerNamePlaceholder}
                  maxLength={80}
                  className="w-full min-h-[46px] px-4 rounded-2xl border border-slate-300 text-base font-semibold focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>

              <div>
                <label className="block text-sm font-extrabold text-slate-800 mb-1.5">
                  {t.contactLabel}
                </label>
                <input
                  type="text"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder={t.contactPlaceholder}
                  maxLength={80}
                  className="w-full min-h-[46px] px-4 rounded-2xl border border-slate-300 text-base focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>
            </section>

            {/* Multi-select Visual Template Picker */}
            <section className="bg-white rounded-3xl border border-orange-200/80 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-extrabold text-slate-800">
                  {t.templateSelectMultiLabel.replace('{count}', String(templates.length))}
                </div>
                <div className="text-xs font-extrabold text-brand-700 bg-brand-50 px-3 py-1 rounded-full border border-brand-200">
                  {t.templateSelectedCount
                    .replace('{count}', String(selectedItems.length))
                    .replace('{amount}', String(step1BaseAmount))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {templates.map((tpl, idx) => {
                  const active = selectedItems.some((it) => it.templateId === tpl.templateId);
                  return (
                    <button
                      key={tpl.templateId || tpl.codeName || idx}
                      type="button"
                      onClick={() => toggleTemplate(tpl)}
                      className={`relative rounded-2xl border-2 p-2 flex flex-col items-center gap-2 transition active:scale-[0.98] ${
                        active
                          ? 'border-brand-600 bg-brand-50 ring-2 ring-brand-200'
                          : 'border-slate-200 bg-slate-50/60 hover:border-brand-300'
                      }`}
                    >
                      {active && (
                        <span className="absolute top-2 right-2 w-6 h-6 rounded-full bg-brand-600 text-white flex items-center justify-center shadow">
                          <Check className="w-3.5 h-3.5" />
                        </span>
                      )}
                      <div className="w-full aspect-[3/4] rounded-xl bg-white border border-slate-100 overflow-hidden flex items-center justify-center p-1">
                        <img
                          src={tpl.imageFile}
                          alt={t.templateBadge.replace('{name}', tpl.codeName)}
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-extrabold ${
                          active ? 'bg-brand-600 text-white' : 'bg-white text-slate-700 border border-slate-200'
                        }`}
                      >
                        {t.templateBadge.replace('{name}', tpl.codeName)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Cut / Uncut Option */}
            <section className="bg-white rounded-3xl border border-orange-200/80 p-4 space-y-2.5">
              <div className="text-sm font-extrabold text-slate-800">{t.cutOptionLabel}</div>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setCutOption('cut')}
                  className={`min-h-[50px] rounded-2xl border-2 font-extrabold text-sm flex items-center justify-center gap-2 transition ${
                    cutOption === 'cut'
                      ? 'border-brand-600 bg-brand-50 text-brand-800'
                      : 'border-slate-200 bg-slate-50 text-slate-600'
                  }`}
                >
                  <Scissors className="w-4 h-4" />
                  <span>{t.cutYes}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCutOption('uncut')}
                  className={`min-h-[50px] rounded-2xl border-2 font-extrabold text-sm flex items-center justify-center gap-2 transition ${
                    cutOption === 'uncut'
                      ? 'border-brand-600 bg-brand-50 text-brand-800'
                      : 'border-slate-200 bg-slate-50 text-slate-600'
                  }`}
                >
                  <Square className="w-4 h-4" />
                  <span>{t.cutNo}</span>
                </button>
              </div>
            </section>

            {/* Sticky Next Button */}
            <div className="fixed sm:static bottom-0 left-0 right-0 z-20 bg-white/95 backdrop-blur border-t sm:border-none border-orange-200 px-4 pt-2.5 safe-pb sm:p-0">
              <div className="max-w-5xl mx-auto flex items-center gap-3">
                <div className="sm:hidden text-left">
                  <div className="text-xs font-bold text-slate-500">
                    {selectedItems.length} • {cutOption === 'cut' ? t.cutYes : t.cutNo}
                  </div>
                  <div className="text-lg font-black text-brand-700">
                    {step1BaseAmount} {t.currencyUnit}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleGoStep2}
                  disabled={!customerName.trim() || selectedItems.length === 0}
                  className="flex-1 min-h-[50px] rounded-2xl bg-brand-600 hover:bg-brand-700 text-white font-extrabold text-base flex items-center justify-center gap-2 disabled:opacity-50 active:scale-[0.99] transition shadow-sm"
                >
                  <span>{t.btnNextStep}</span>
                  <ArrowRight className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Step 2 Header + Back Button */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="min-h-[44px] px-4 rounded-2xl bg-white border border-slate-300 text-slate-700 text-sm font-extrabold flex items-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>{t.btnBackStep}</span>
              </button>
              <div className="inline-flex items-center px-3 py-1 rounded-full bg-brand-100 text-brand-800 text-xs font-extrabold">
                {t.step2Badge}
              </div>
            </div>

            {/* Selected Customer & Cut Summary Pill */}
            <div className="bg-white rounded-2xl border border-orange-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="font-extrabold text-slate-900">
                {customerName}
                {contact.trim() && (
                  <span className="ml-2 text-xs font-bold text-slate-500">({contact.trim()})</span>
                )}
              </div>
              <span className="px-3 py-1 rounded-xl bg-brand-50 border border-brand-200 text-brand-800 text-xs font-extrabold">
                {cutOption === 'cut' ? t.cutYes : t.cutNo}
              </span>
            </div>

            {/* Per-Template Sheet Counters (Mode A) */}
            <section className="bg-white rounded-3xl border border-orange-200/80 p-4 space-y-3">
              <div className="text-sm font-extrabold text-slate-800">
                {t.copiesPerTemplateTitle.replace('{total}', String(orderPricing.totalCopies))}
              </div>
              <div className="space-y-2.5">
                {selectedItems.map((it) => {
                  const tplObj = templateMap.get(it.templateId);
                  const linePrice =
                    paymentMethod === 'free'
                      ? 0
                      : pricing.firstSheetPrice + Math.max(0, it.copies - 1) * pricing.extraSheetPrice;

                  return (
                    <div
                      key={it.templateId}
                      className="p-2.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {tplObj && (
                          <img
                            src={tplObj.imageFile}
                            alt={it.templateName}
                            className="w-11 h-14 object-contain bg-white rounded-lg border border-slate-200 p-0.5 flex-shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="font-extrabold text-slate-900 text-sm">
                            {t.templateBadge.replace('{name}', it.templateName)}
                          </div>
                          <div className="text-xs font-bold text-brand-700">
                            {linePrice} {t.currencyUnit}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-shrink-0">
                        <button
                          type="button"
                          onClick={() => updateItemCopies(it.templateId, -1)}
                          disabled={it.copies <= 1}
                          className="w-11 h-11 rounded-xl bg-white border border-slate-300 text-slate-700 flex items-center justify-center disabled:opacity-30 active:scale-95"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="w-12 text-center font-black text-base text-slate-900">
                          {it.copies} <span className="text-xs font-bold text-slate-500">{t.copiesUnit}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => updateItemCopies(it.templateId, 1)}
                          disabled={it.copies >= 4}
                          className="w-11 h-11 rounded-xl bg-white border border-slate-300 text-slate-700 flex items-center justify-center disabled:opacity-30 active:scale-95"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Follow Discount + Payment Method + Pricing Summary */}
            <section className="bg-white rounded-3xl border border-orange-200/80 p-4 space-y-4">
              {/* Follow Discount Toggle */}
              <button
                type="button"
                onClick={() => setIsFollowed((v) => !v)}
                className={`w-full min-h-[54px] px-4 rounded-2xl border-2 flex items-center justify-between gap-3 transition ${
                  isFollowed
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                    : 'border-slate-200 bg-slate-50 text-slate-700'
                }`}
              >
                <div className="flex items-center gap-2.5 font-extrabold text-sm">
                  <Heart className={`w-5 h-5 ${isFollowed ? 'fill-emerald-600 text-emerald-600' : 'text-slate-400'}`} />
                  <span>{t.followLabel}</span>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-black ${
                    isFollowed ? 'bg-emerald-600 text-white' : 'bg-white border border-slate-200 text-slate-600'
                  }`}
                >
                  {t.followDiscountBadge.replace('{discount}', String(pricing.followDiscount))}
                </span>
              </button>

              {/* Payment Method */}
              <div>
                <div className="text-sm font-extrabold text-slate-800 mb-2">{t.paymentLabel}</div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['transfer', t.payTransfer],
                      ['cash', t.payCash],
                      ['free', t.payFree]
                    ] as const
                  ).map(([method, label]) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setPaymentMethod(method)}
                      className={`min-h-[46px] rounded-2xl text-xs sm:text-sm font-bold border transition ${
                        paymentMethod === method
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Amount Breakdown */}
              <div className="p-3.5 rounded-2xl bg-brand-50 border border-brand-200 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                  <span>{t.subtotalLabel}</span>
                  <span>{orderPricing.subtotal} {t.currencyUnit}</span>
                </div>
                {orderPricing.discount > 0 && (
                  <div className="flex items-center justify-between text-xs font-bold text-emerald-700">
                    <span>{t.discountRowLabel}</span>
                    <span>-{orderPricing.discount} {t.currencyUnit}</span>
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-brand-200">
                  <div>
                    <div className="text-xs font-bold text-brand-800">{t.calculatedAmountLabel}</div>
                    <div className="text-2xl font-black text-brand-700">
                      {orderPricing.total} {t.currencyUnit}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomAmountEnabled((v) => !v);
                      if (!customAmountEnabled) setCustomAmount(String(orderPricing.total));
                    }}
                    className="min-h-[44px] px-3 rounded-xl bg-white border border-brand-200 text-xs font-bold text-brand-800"
                  >
                    {t.customAmountToggle}
                  </button>
                </div>
              </div>

              {customAmountEnabled && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">{t.finalAmountLabel}</label>
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={customAmount}
                    onChange={(e) => setCustomAmount(e.target.value)}
                    className="w-full min-h-[46px] px-4 rounded-2xl border border-slate-300 text-base font-bold"
                  />
                </div>
              )}

              {/* Transfer Slip: Direct Camera Capture + Gallery Picker */}
              <div>
                <div className="text-sm font-extrabold text-slate-800 mb-2">{t.slipLabel}</div>
                {!slipBase64 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="min-h-[52px] rounded-2xl border-2 border-dashed border-brand-300 bg-brand-50/70 hover:border-brand-500 flex items-center justify-center gap-2 text-sm font-extrabold text-brand-800 cursor-pointer px-3">
                      <Camera className="w-5 h-5 text-brand-600" />
                      <span>{compressingSlip ? t.slipCompressing : t.slipCameraBtn}</span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={handleSlipPick}
                        disabled={compressingSlip}
                        className="hidden"
                      />
                    </label>

                    <label className="min-h-[52px] rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 hover:border-brand-400 flex items-center justify-center gap-2 text-sm font-bold text-slate-700 cursor-pointer px-3">
                      <ImageIcon className="w-5 h-5 text-slate-600" />
                      <span>{t.slipGalleryBtn}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleSlipPick}
                        disabled={compressingSlip}
                        className="hidden"
                      />
                    </label>
                  </div>
                ) : (
                  <div className="p-3 rounded-2xl border border-emerald-200 bg-emerald-50/50 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <img src={slipBase64} alt="Slip" className="w-14 h-14 rounded-xl object-cover border border-slate-200" />
                      <span className="text-xs font-bold text-emerald-700">{t.slipReadyTag}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSlipBase64('')}
                      className="min-h-[44px] px-3 rounded-xl bg-white border border-rose-200 text-rose-600 text-xs font-bold flex items-center gap-1"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>{t.slipRemove}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Notes */}
              <div>
                <label className="block text-sm font-extrabold text-slate-800 mb-1">{t.notesLabel}</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t.notesPlaceholder}
                  maxLength={200}
                  className="w-full min-h-[46px] px-4 rounded-2xl border border-slate-300 text-base"
                />
              </div>
            </section>

            {/* Sticky Submit Bar */}
            <div className="fixed sm:static bottom-0 left-0 right-0 z-20 bg-white/95 backdrop-blur border-t sm:border-none border-orange-200 px-4 pt-2.5 safe-pb sm:p-0">
              <div className="max-w-5xl mx-auto flex items-center gap-3">
                <div className="sm:hidden text-left">
                  <div className="text-xs font-bold text-slate-500">
                    {orderPricing.totalCopies} {t.copiesUnit}
                  </div>
                  <div className="text-lg font-black text-brand-700">
                    {finalAmount} {t.currencyUnit}
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={submitting || compressingSlip}
                  className="flex-1 min-h-[50px] rounded-2xl bg-brand-600 hover:bg-brand-700 text-white font-extrabold text-base flex items-center justify-center gap-2 disabled:opacity-50 active:scale-[0.99] transition shadow-sm"
                >
                  <Send className="w-5 h-5" />
                  <span>{submitting ? t.submittingQueue : t.submitQueueBtn}</span>
                </button>
              </div>
            </div>
          </form>
        )
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 bg-white p-3 rounded-2xl border border-orange-200">
            <span className="text-xs font-bold text-slate-500">{t.readOnlyListNote}</span>
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="min-h-[44px] px-3 rounded-xl bg-brand-50 text-brand-700 text-xs font-bold flex items-center gap-1.5"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{t.boothRefresh}</span>
            </button>
          </div>

          {queues.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center text-sm font-bold text-slate-400">
              {t.noQueuesToday}
            </div>
          ) : (
            queues
              .slice()
              .reverse()
              .map((q) => {
                const badge = statusBadge(q.status);
                return (
                  <div
                    key={q.queueId}
                    className="bg-white rounded-2xl border border-slate-200 p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-lg bg-slate-900 text-white text-xs font-extrabold">
                          {q.queueNumber}
                        </span>
                        <span className="font-extrabold text-slate-900 truncate">{q.customerName}</span>
                        <span className="px-2 py-0.5 rounded-md bg-orange-50 text-brand-800 border border-orange-200 text-xs font-bold">
                          {q.cutOption === 'cut' ? t.cutYes : t.cutNo}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-slate-500 mt-1">
                        {q.templateName} • {q.copies} {t.copiesUnit} • {q.finalAmount} {t.currencyUnit}
                        {q.contact ? ` • ${q.contact}` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      {q.status === 'waiting' && (
                        <button
                          type="button"
                          onClick={() => startEditQueue(q)}
                          className="p-2 rounded-xl bg-brand-50 text-brand-700 hover:bg-brand-100"
                          aria-label={t.btnEditSpecs}
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                      )}
                      {q.slipUrl && (
                        <a
                          href={q.slipUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="p-2 rounded-xl bg-slate-100 text-slate-700"
                          aria-label={t.viewSlip}
                        >
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      )}
                      <span className={`px-2.5 py-1 rounded-xl border text-xs font-extrabold ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                  </div>
                );
              })
          )}
        </div>
      )}
    </div>
  );
};
