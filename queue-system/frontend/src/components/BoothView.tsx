import React, { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Heart,
  Minus,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Scissors,
  Search,
  Square,
  XCircle
} from 'lucide-react';
import { locales, translateError, type Lang } from '../locales';
import { queueApi } from '../services/queueApi';
import type {
  CutOption,
  PhotoboothLaunchPayload,
  QueueItem,
  QueueStatus,
  QueueSummary,
  TemplateOption,
  TemplateOrderItem
} from '../types';

interface BoothViewProps {
  lang: Lang;
  pin: string;
  templates: TemplateOption[];
  queues: QueueItem[];
  summary: QueueSummary;
  onQueueUpdated: (updater: (prev: QueueItem[]) => QueueItem[]) => void;
  onRefresh: () => void;
  refreshing: boolean;
  onPrepareBoothPayload?: (payload: PhotoboothLaunchPayload) => void;
}

export const BoothView: React.FC<BoothViewProps> = ({
  lang,
  pin,
  templates,
  queues,
  summary,
  onQueueUpdated,
  onRefresh,
  refreshing,
  onPrepareBoothPayload
}) => {
  const t = locales[lang];
  const [filter, setFilter] = useState<'active' | QueueStatus>('active');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>('');
  const [editing, setEditing] = useState(false);
  const [editItems, setEditItems] = useState<TemplateOrderItem[]>([]);
  const [editCutOption, setEditCutOption] = useState<CutOption>('cut');
  const [editNotes, setEditNotes] = useState<string>('');
  const [busyAction, setBusyAction] = useState(false);
  const [error, setError] = useState('');

  const filteredQueues = useMemo(() => {
    const qLower = search.trim().toLowerCase();
    return queues.filter((item) => {
      if (filter === 'active') {
        if (item.status !== 'waiting' && item.status !== 'shooting') return false;
      } else if (item.status !== filter) {
        return false;
      }
      if (!qLower) return true;
      return (
        item.customerName.toLowerCase().includes(qLower) ||
        item.queueNumber.toLowerCase().includes(qLower) ||
        (item.contact || '').toLowerCase().includes(qLower)
      );
    });
  }, [queues, filter, search]);

  const selectedQueue = useMemo(() => {
    const exact = queues.find((q) => q.queueId === selectedId);
    return exact || filteredQueues[0] || null;
  }, [queues, selectedId, filteredQueues]);

  const templateMap = useMemo(() => {
    const map = new Map<number, TemplateOption>();
    for (const tpl of templates) map.set(tpl.templateId, tpl);
    return map;
  }, [templates]);

  const handleSelectQueue = (item: QueueItem) => {
    setSelectedId(item.queueId);
    setEditing(false);
    setError('');
  };

  const handleStatusChange = async (queueId: string, nextStatus: QueueStatus) => {
    if (busyAction) return;
    setBusyAction(true);
    setError('');

    const previous = queues;
    onQueueUpdated((prev) =>
      prev.map((q) => (q.queueId === queueId ? { ...q, status: nextStatus } : q))
    );

    if (nextStatus === 'shooting' && selectedQueue && onPrepareBoothPayload) {
      onPrepareBoothPayload({
        queueId: selectedQueue.queueId,
        queueNumber: selectedQueue.queueNumber,
        customerName: selectedQueue.customerName,
        cutOption: selectedQueue.cutOption,
        templateItems: selectedQueue.templateItems
      });
    }

    try {
      await queueApi.updateQueueStatus(pin, queueId, nextStatus);
      onRefresh();
    } catch (err: any) {
      onQueueUpdated(() => previous);
      setError(translateError(lang, err?.message || 'network_error'));
    } finally {
      setBusyAction(false);
    }
  };

  const startEditing = () => {
    if (!selectedQueue) return;
    setEditItems(selectedQueue.templateItems.map((it) => ({ ...it })));
    setEditCutOption(selectedQueue.cutOption);
    setEditNotes(selectedQueue.notes);
    setEditing(true);
  };

  const toggleEditTemplate = (tpl: TemplateOption) => {
    setEditItems((prev) => {
      const exists = prev.some((it) => it.templateId === tpl.templateId);
      if (exists) {
        if (prev.length === 1) return prev; // Keep at least 1 selected template
        return prev.filter((it) => it.templateId !== tpl.templateId);
      }
      return [...prev, { templateId: tpl.templateId, templateName: tpl.codeName, copies: 1 }];
    });
  };

  const updateEditItemCopies = (templateId: number, delta: number) => {
    setEditItems((prev) =>
      prev.map((it) =>
        it.templateId === templateId
          ? { ...it, copies: Math.max(1, it.copies + delta) }
          : it
      )
    );
  };

  const handleSaveEdits = async () => {
    if (!selectedQueue || busyAction || editItems.length === 0) return;
    setBusyAction(true);
    setError('');
    const totalCopies = editItems.reduce((sum, it) => sum + it.copies, 0);
    const label = editItems.map((it) => `#${it.templateName} (${it.copies})`).join(', ');

    try {
      await queueApi.updateQueueDetails(pin, {
        queueId: selectedQueue.queueId,
        templateItems: editItems,
        cutOption: editCutOption,
        notes: editNotes
      });
      onQueueUpdated((prev) =>
        prev.map((q) =>
          q.queueId === selectedQueue.queueId
            ? {
                ...q,
                templateId: editItems[0].templateId,
                templateName: label,
                templateItems: editItems,
                copies: totalCopies,
                cutOption: editCutOption,
                notes: editNotes
              }
            : q
        )
      );
      setEditing(false);
    } catch (err: any) {
      setError(translateError(lang, err?.message || 'network_error'));
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 gap-4">
      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="bg-white rounded-2xl border border-amber-200 p-3">
          <div className="text-xs font-bold text-slate-500">{t.statWaiting}</div>
          <div className="text-2xl font-black text-amber-600">{summary.waiting}</div>
        </div>
        <div className="bg-white rounded-2xl border border-brand-200 p-3">
          <div className="text-xs font-bold text-slate-500">{t.statShooting}</div>
          <div className="text-2xl font-black text-brand-600">{summary.shooting}</div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-3">
          <div className="text-xs font-bold text-slate-500">{t.statDone}</div>
          <div className="text-2xl font-black text-emerald-600">{summary.completed}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-3">
          <div className="text-xs font-bold text-slate-500">{t.statRevenue}</div>
          <div className="text-2xl font-black text-slate-900">
            {summary.totalAmount.toLocaleString()} {t.currencyUnit}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-bold">
          {error}
        </div>
      )}

      {/* Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1">
        {/* Left List */}
        <div className="lg:col-span-5 bg-white rounded-3xl border border-orange-200/80 p-4 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-slate-300 text-base sm:text-sm"
              />
            </div>
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="min-h-[44px] px-3 rounded-xl bg-brand-50 text-brand-700 text-xs font-extrabold flex items-center gap-1.5"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{t.boothRefresh}</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {(
              [
                ['active', `${t.tabWaiting} / ${t.tabShooting}`],
                ['completed', t.tabCompleted],
                ['cancelled', t.statusCancelled]
              ] as const
            ).map(([tabKey, label]) => (
              <button
                key={tabKey}
                type="button"
                onClick={() => setFilter(tabKey)}
                className={`min-h-[40px] px-3 rounded-xl text-xs font-extrabold whitespace-nowrap transition ${
                  filter === tabKey
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 space-y-2 max-h-[420px] lg:max-h-[560px] overflow-y-auto pr-1">
            {filteredQueues.length === 0 ? (
              <div className="py-12 text-center text-sm font-bold text-slate-400">{t.noQueuesToday}</div>
            ) : (
              filteredQueues.map((q) => {
                const isSelected = selectedQueue?.queueId === q.queueId;
                return (
                  <button
                    key={q.queueId}
                    type="button"
                    onClick={() => handleSelectQueue(q)}
                    className={`w-full min-h-[60px] text-left p-3 rounded-2xl border-2 flex items-center justify-between gap-3 transition ${
                      isSelected
                        ? 'border-brand-600 bg-brand-50'
                        : 'border-slate-200 bg-white hover:border-brand-300'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-lg bg-slate-900 text-white text-xs font-black">
                          {q.queueNumber}
                        </span>
                        <span className="font-extrabold text-slate-900 truncate">{q.customerName}</span>
                        <span className="px-2 py-0.5 rounded-md bg-orange-50 text-brand-800 border border-orange-200 text-xs font-bold">
                          {q.cutOption === 'cut' ? t.cutYes : t.cutNo}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-slate-500 mt-1 truncate">
                        {q.templateName} • {q.copies} {t.copiesUnit}
                        {q.contact ? ` • ${q.contact}` : ''}
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-xl text-xs font-extrabold flex-shrink-0 ${
                        q.status === 'shooting'
                          ? 'bg-brand-600 text-white'
                          : q.status === 'completed'
                          ? 'bg-emerald-100 text-emerald-800'
                          : q.status === 'cancelled'
                          ? 'bg-slate-100 text-slate-500'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {q.status === 'shooting'
                        ? t.statusShooting
                        : q.status === 'completed'
                        ? t.statusCompleted
                        : q.status === 'cancelled'
                        ? t.statusCancelled
                        : t.statusWaiting}
                    </span>
                    {(q.status === 'waiting' || q.status === 'shooting') && (
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!busyAction) handleStatusChange(q.queueId, 'completed');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.stopPropagation();
                            if (!busyAction) handleStatusChange(q.queueId, 'completed');
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex-shrink-0"
                      >
                        {t.statusCompleted}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Detail / Action Card */}
        <div className="lg:col-span-7 bg-white rounded-3xl border border-orange-200/80 p-5 flex flex-col justify-between gap-4">
          {!selectedQueue ? (
            <div className="flex-1 flex items-center justify-center text-slate-400 font-bold text-sm py-16">
              {t.selectCustomerHint}
            </div>
          ) : (
            <>
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-3 py-1 rounded-xl bg-slate-900 text-white text-sm font-black">
                        {selectedQueue.queueNumber}
                      </span>
                      <h2 className="text-2xl font-black text-slate-900">{selectedQueue.customerName}</h2>
                      <span
                        className={`px-3 py-1 rounded-xl text-xs font-black flex items-center gap-1 border ${
                          selectedQueue.cutOption === 'cut'
                            ? 'bg-brand-50 text-brand-800 border-brand-200'
                            : 'bg-slate-100 text-slate-700 border-slate-300'
                        }`}
                      >
                        {selectedQueue.cutOption === 'cut' ? (
                          <Scissors className="w-3.5 h-3.5" />
                        ) : (
                          <Square className="w-3.5 h-3.5" />
                        )}
                        <span>{selectedQueue.cutOption === 'cut' ? t.cutYes : t.cutNo}</span>
                      </span>
                      {selectedQueue.isFollowed && (
                        <span className="px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-extrabold flex items-center gap-1">
                          <Heart className="w-3.5 h-3.5 fill-emerald-600" />
                          <span>-{selectedQueue.discountAmount}{t.currencyUnit}</span>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-slate-500 mt-2">
                      <span className="flex items-center gap-1 text-slate-700">
                        <Phone className="w-3.5 h-3.5 text-brand-600" />
                        <span>{selectedQueue.contact || t.noContact}</span>
                      </span>
                      <span>
                        • {selectedQueue.finalAmount} {t.currencyUnit} ({selectedQueue.paymentMethod})
                      </span>
                      {selectedQueue.notes && <span>• {selectedQueue.notes}</span>}
                    </div>
                  </div>

                  {selectedQueue.slipUrl ? (
                    <a
                      href={selectedQueue.slipUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="min-h-[44px] px-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-extrabold flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>{t.viewSlip}</span>
                    </a>
                  ) : (
                    <span className="text-xs font-bold text-slate-400">{t.noSlip}</span>
                  )}
                </div>

                {/* Specs Grid or On-Site Editor */}
                {!editing ? (
                  <div className="bg-orange-50/60 rounded-2xl p-4 border border-orange-100 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-extrabold text-slate-800">
                        {t.copiesLabel}: <span className="text-brand-700">{selectedQueue.copies} {t.copiesUnit}</span>
                      </div>
                      <button
                        type="button"
                        onClick={startEditing}
                        className="min-h-[44px] px-3.5 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-extrabold inline-flex items-center gap-1.5"
                      >
                        <Edit3 className="w-4 h-4" />
                        <span>{t.btnEditSpecs}</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {selectedQueue.templateItems.map((item) => {
                        const tplObj = templateMap.get(item.templateId);
                        return (
                          <div
                            key={item.templateId}
                            className="bg-white rounded-2xl border border-slate-200 p-2.5 flex flex-col items-center gap-2"
                          >
                            <div className="w-full aspect-[3/4] max-h-44 flex items-center justify-center bg-slate-50 rounded-xl p-1">
                              {tplObj ? (
                                <img
                                  src={tplObj.imageFile}
                                  alt={item.templateName}
                                  className="max-h-full max-w-full object-contain"
                                />
                              ) : (
                                <span className="font-black text-slate-400">#{item.templateName}</span>
                              )}
                            </div>
                            <div className="text-center">
                              <div className="text-sm font-black text-slate-900">
                                {t.templateBadge.replace('{name}', item.templateName)}
                              </div>
                              <div className="text-xs font-black text-brand-600">
                                × {item.copies} {t.copiesUnit}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-3">
                    <div className="grid grid-cols-4 gap-2">
                      {templates.map((tpl) => {
                        const active = editItems.some((it) => it.templateId === tpl.templateId);
                        return (
                          <button
                            key={tpl.templateId}
                            type="button"
                            onClick={() => toggleEditTemplate(tpl)}
                            className={`relative p-1.5 rounded-xl border-2 flex flex-col items-center gap-1 ${
                              active ? 'border-brand-600 bg-brand-50' : 'border-slate-200 bg-white'
                            }`}
                          >
                            {active && (
                              <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-brand-600 text-white flex items-center justify-center">
                                <Check className="w-3 h-3" />
                              </span>
                            )}
                            <img src={tpl.imageFile} alt={tpl.codeName} className="h-14 object-contain" />
                            <span className="text-xs font-bold">#{tpl.codeName}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="space-y-2">
                      {editItems.map((it) => (
                        <div key={it.templateId} className="flex items-center justify-between bg-white px-3 py-2 rounded-xl border border-slate-200">
                          <span className="text-xs font-extrabold">{t.templateBadge.replace('{name}', it.templateName)}</span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => updateEditItemCopies(it.templateId, -1)}
                              className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center"
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <span className="text-sm font-black w-6 text-center">{it.copies}</span>
                            <button
                              type="button"
                              onClick={() => updateEditItemCopies(it.templateId, 1)}
                              className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setEditCutOption('cut')}
                        className={`min-h-[42px] rounded-xl border text-xs font-extrabold ${
                          editCutOption === 'cut' ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        {t.cutYes}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditCutOption('uncut')}
                        className={`min-h-[42px] rounded-xl border text-xs font-extrabold ${
                          editCutOption === 'uncut' ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        {t.cutNo}
                      </button>
                    </div>

                    <input
                      type="text"
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      placeholder={t.notesPlaceholder}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-base sm:text-sm bg-white"
                    />

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleSaveEdits}
                        disabled={busyAction}
                        className="min-h-[44px] px-4 rounded-xl bg-brand-600 text-white text-xs font-extrabold"
                      >
                        {t.btnSaveSpecs}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditing(false)}
                        className="min-h-[44px] px-4 rounded-xl bg-white border border-slate-300 text-slate-600 text-xs font-extrabold"
                      >
                        {t.btnCancelEdit}
                      </button>
                    </div>
                  </div>
                )}

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-600">
                  {t.boothIntegrationNote
                    .replace('{summary}', selectedQueue.templateName)
                    .replace('{cut}', selectedQueue.cutOption === 'cut' ? t.cutYes : t.cutNo)}
                </div>
              </div>

              {/* Booth Action Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
                {selectedQueue.status === 'waiting' && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => handleStatusChange(selectedQueue.queueId, 'shooting')}
                    className="min-h-[52px] rounded-2xl bg-brand-600 hover:bg-brand-700 text-white font-extrabold flex items-center justify-center gap-2"
                  >
                    <Camera className="w-5 h-5" />
                    <span>{t.btnStartShooting}</span>
                  </button>
                )}

                {(selectedQueue.status === 'waiting' || selectedQueue.status === 'shooting') && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => handleStatusChange(selectedQueue.queueId, 'completed')}
                    className="min-h-[52px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold flex items-center justify-center gap-2"
                  >
                    <CheckCircle2 className="w-5 h-5" />
                    <span>{t.btnMarkDone}</span>
                  </button>
                )}

                {selectedQueue.status !== 'waiting' && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => handleStatusChange(selectedQueue.queueId, 'waiting')}
                    className="min-h-[48px] rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 font-extrabold flex items-center justify-center gap-2"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>{t.btnRestoreWaiting}</span>
                  </button>
                )}

                {selectedQueue.status !== 'cancelled' && selectedQueue.status !== 'completed' && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => handleStatusChange(selectedQueue.queueId, 'cancelled')}
                    className="min-h-[48px] rounded-2xl bg-slate-100 text-slate-600 font-extrabold flex items-center justify-center gap-2"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>{t.btnCancelQueue}</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
