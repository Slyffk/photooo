export type StaffRole = 'admin' | 'cashier' | 'booth';
export type PaymentMethod = 'transfer' | 'cash' | 'free';
export type QueueStatus = 'waiting' | 'shooting' | 'completed' | 'cancelled';
export type CutOption = 'cut' | 'uncut';

export interface PricingConfig {
  firstSheetPrice: number;
  extraSheetPrice: number;
  followDiscount: number;
}

export interface EventItem {
  eventId: number;
  eventName: string;
  firstSheetPrice: number;
  extraSheetPrice: number;
  followDiscount: number;
  slipFolderId?: string;
  createdAt?: string;
}

export interface TemplateOption {
  templateId: number;
  codeName: string;
  imageFile: string;
  layoutType: string;
  isActive: boolean;
  displayOrder: number;
  eventId?: number;
}

export interface TemplateOrderItem {
  templateId: number;
  templateName: string;
  copies: number;
}

export interface QueueItem {
  queueId: string;
  queueNumber: string;
  dateKey: string;
  customerName: string;
  contact: string;
  cutOption: CutOption;
  isFollowed: boolean;
  discountAmount: number;
  templateId: number;
  templateName: string;
  templateItems: TemplateOrderItem[];
  copies: number;
  paymentMethod: PaymentMethod;
  calculatedAmount: number;
  finalAmount: number;
  slipUrl: string;
  status: QueueStatus;
  notes: string;
  createdAt: string;
  shootingAt: string;
  completedAt: string;
  eventId?: number;
  eventName?: string;
}

export interface QueueSummary {
  waiting: number;
  shooting: number;
  completed: number;
  cancelled: number;
  totalAmount: number;
}

/** Prepared contract for linking this standalone queue directly into the Photobooth camera later. */
export interface PhotoboothLaunchPayload {
  queueId: string;
  queueNumber: string;
  customerName: string;
  cutOption: CutOption;
  templateItems: TemplateOrderItem[];
}
