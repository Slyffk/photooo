export interface RemoteQueueTemplateItem {
  templateId: number;
  templateName: string;
  copies: number;
}

export interface RemoteQueueItem {
  queueId: string;
  queueNumber: string;
  customerName: string;
  templateId: number;
  templateName: string;
  templateItems: RemoteQueueTemplateItem[];
  copies: number;
  status: 'waiting' | 'shooting' | 'completed' | 'cancelled';
  notes?: string;
}

async function postQueueAction<T>(url: string, payload: Record<string, unknown>): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!data || data.status !== 'success') {
    throw new Error(data?.msg || 'queue_api_error');
  }
  return data as T;
}

export const queueBridge = {
  listQueues: (url: string, pin: string) =>
    postQueueAction<{ queues: RemoteQueueItem[]; activeEvent?: { eventName: string } }>(url, {
      action: 'listQueues',
      pin
    }),

  updateStatus: (url: string, pin: string, queueId: string, status: 'shooting' | 'completed') =>
    postQueueAction<{ queueId: string }>(url, {
      action: 'updateQueueStatus',
      pin,
      queueId,
      status
    }),

  syncTemplates: (
    url: string,
    adminPin: string,
    templates: Array<{
      templateId: number;
      codeName: string;
      layoutType: string;
      isActive: boolean;
      displayOrder: number;
      imageFile?: string;
      imageBase64?: string;
    }>
  ) =>
    postQueueAction<{ templates: unknown[] }>(url, {
      action: 'syncTemplates',
      pin: adminPin,
      templates
    })
};
