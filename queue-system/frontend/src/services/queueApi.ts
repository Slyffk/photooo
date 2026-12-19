import type {
  CutOption,
  EventItem,
  PaymentMethod,
  PricingConfig,
  QueueItem,
  QueueStatus,
  QueueSummary,
  StaffRole,
  TemplateOption,
  TemplateOrderItem
} from '../types';

const STORAGE_URL_KEY = 'photobooth_queue_apps_script_url';

export function getAppsScriptUrl(): string {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_URL_KEY) : '';
  const envUrl = import.meta.env.VITE_APPS_SCRIPT_URL || '';
  return (saved || envUrl || '').trim();
}

export function setAppsScriptUrl(url: string): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(STORAGE_URL_KEY, url.trim());
  }
}

export function calculateOrderPricing(
  items: TemplateOrderItem[],
  paymentMethod: PaymentMethod,
  isFollowed: boolean,
  pricing: PricingConfig
): { subtotal: number; discount: number; total: number; totalCopies: number } {
  let subtotal = 0;
  let totalCopies = 0;
  for (const item of items) {
    const c = Math.max(1, Math.round(item.copies));
    totalCopies += c;
    subtotal += pricing.firstSheetPrice + Math.max(0, c - 1) * pricing.extraSheetPrice;
  }

  if (paymentMethod === 'free') {
    return { subtotal: 0, discount: 0, total: 0, totalCopies };
  }

  const discount = isFollowed ? Math.min(subtotal, pricing.followDiscount) : 0;
  return {
    subtotal,
    discount,
    total: Math.max(0, subtotal - discount),
    totalCopies
  };
}

async function resizeImageToDataUrl(
  file: File,
  opts: { maxDim: number; quality: number; mimeType: 'image/jpeg' | 'image/png' }
): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('invalid_file'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('invalid_image'));
    el.src = dataUrl;
  });

  const scale = Math.min(1, opts.maxDim / Math.max(img.width || 1, img.height || 1));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas_unavailable');

  if (opts.mimeType === 'image/jpeg') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(img, 0, 0, w, h);
  return opts.mimeType === 'image/png'
    ? canvas.toDataURL('image/png')
    : canvas.toDataURL('image/jpeg', opts.quality);
}

/** Compress transfer slip client-side (~100KB JPEG) so Apps Script Drive upload finishes quickly over 4G. */
export function compressSlipImage(file: File, maxDim = 900, quality = 0.72): Promise<string> {
  return resizeImageToDataUrl(file, { maxDim, quality, mimeType: 'image/jpeg' });
}

/** Resize template preview image while preserving PNG transparency when uploading a PNG. */
export function prepareTemplateImage(file: File, maxDim = 700): Promise<string> {
  const isPng = file.type === 'image/png' || file.name.toLowerCase().endsWith('.png');
  return resizeImageToDataUrl(file, {
    maxDim,
    quality: 0.85,
    mimeType: isPng ? 'image/png' : 'image/jpeg'
  });
}

async function postAction<T>(payload: Record<string, unknown>): Promise<T> {
  const url = getAppsScriptUrl();
  if (!url) {
    throw new Error('api_url_missing');
  }

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
  } catch {
    throw new Error('network_error');
  }

  if (!res.ok) {
    throw new Error('network_error');
  }

  const json = await res.json();
  if (json.status !== 'success') {
    throw new Error(json.msg || 'network_error');
  }
  return json as T;
}

export const queueApi = {
  verifyPin: (pin: string) =>
    postAction<{
      role: StaffRole;
      activeEvent?: EventItem;
      events?: EventItem[];
      pricing: PricingConfig;
      templates: TemplateOption[];
    }>({
      action: 'verifyPin',
      pin
    }),

  listQueues: (pin: string, dateKey?: string) =>
    postAction<{
      role: StaffRole;
      dateKey: string;
      activeEvent?: EventItem;
      events?: EventItem[];
      pricing: PricingConfig;
      templates: TemplateOption[];
      queues: QueueItem[];
      summary: QueueSummary;
    }>({
      action: 'listQueues',
      pin,
      dateKey
    }),

  createQueue: (
    pin: string,
    data: {
      customerName: string;
      contact: string;
      cutOption: CutOption;
      isFollowed: boolean;
      templateItems: TemplateOrderItem[];
      paymentMethod: PaymentMethod;
      finalAmount: number;
      slipBase64?: string;
      notes?: string;
    }
  ) =>
    postAction<{ queue: QueueItem }>({
      action: 'createQueue',
      pin,
      ...data
    }),

  updateQueueStatus: (pin: string, queueId: string, status: QueueStatus) =>
    postAction<{ queueId: string; nextStatus: QueueStatus }>({
      action: 'updateQueueStatus',
      pin,
      queueId,
      status
    }),

  updateQueueDetails: (
    pin: string,
    data: {
      queueId: string;
      customerName?: string;
      contact?: string;
      templateItems?: TemplateOrderItem[];
      cutOption?: CutOption;
      paymentMethod?: PaymentMethod;
      isFollowed?: boolean;
      finalAmount?: number;
      slipBase64?: string;
      notes?: string;
    }
  ) =>
    postAction<{ queueId: string }>({
      action: 'updateQueueDetails',
      pin,
      ...data
    }),

  updatePricing: (pin: string, data: PricingConfig) =>
    postAction<{ pricing: PricingConfig; activeEvent?: EventItem; events?: EventItem[] }>({
      action: 'updatePricing',
      pin,
      ...data
    }),

  saveTemplate: (
    pin: string,
    data: {
      templateId?: number;
      codeName: string;
      imageFile?: string;
      imageBase64?: string;
      layoutType: string;
      isActive: boolean;
      displayOrder: number;
      eventId?: number;
    }
  ) =>
    postAction<{ templates: TemplateOption[] }>({
      action: 'saveTemplate',
      pin,
      ...data
    }),

  deleteTemplate: (pin: string, templateId: number) =>
    postAction<{ templates: TemplateOption[] }>({
      action: 'deleteTemplate',
      pin,
      templateId
    }),

  saveEvent: (
    pin: string,
    data: {
      eventId?: number;
      eventName: string;
      firstSheetPrice: number;
      extraSheetPrice: number;
      followDiscount: number;
    }
  ) =>
    postAction<{ activeEvent: EventItem; events: EventItem[]; pricing: PricingConfig }>({
      action: 'saveEvent',
      pin,
      ...data
    }),

  setActiveEvent: (pin: string, eventId: number) =>
    postAction<{
      activeEvent: EventItem;
      events: EventItem[];
      pricing: PricingConfig;
      templates: TemplateOption[];
      queues: QueueItem[];
      summary: QueueSummary;
    }>({
      action: 'setActiveEvent',
      pin,
      eventId
    })
};
