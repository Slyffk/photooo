export interface DisplaySyncState {
  screen: string;
  language?: 'th' | 'en';
  countdown?: number | null;
  flash?: boolean;
  currentShot?: number;
  totalShots?: number;
  templateName?: string;
  templateThumbnailUrl?: string;
  templateOverlayUrl?: string;
  templateSlotsJson?: string;
  canvasWidth?: number;
  canvasHeight?: number;
  capturedPhotoUrls?: string[];
  finalPhotoJpgUrl?: string;
  finalPhotoGifUrl?: string;
  finalPhotoVideoUrl?: string;
  qrDataUrl?: string;
  isComposing?: boolean;
  mirror?: boolean;
  theme?: 'christmas' | 'graduation' | 'paper' | 'ischool';
  cameraDeviceId?: string;
  requestCameraYield?: boolean;
  relayFrameDataUrl?: string;
}

const CHANNEL_NAME = 'ischool_kiosk_sync';

class DisplaySyncService {
  private channel: BroadcastChannel | null = null;

  constructor() {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      this.channel = new BroadcastChannel(CHANNEL_NAME);
    }
  }

  public broadcast(state: Partial<DisplaySyncState>): void {
    try {
      this.channel?.postMessage({
        type: 'STATE_UPDATE',
        payload: state,
        timestamp: Date.now()
      });
    } catch {
      // Ignore if channel closed or unsupported
    }
  }

  public subscribe(callback: (state: Partial<DisplaySyncState>) => void): () => void {
    if (!this.channel) return () => {};

    const handler = (event: MessageEvent) => {
      if (event.data?.type === 'STATE_UPDATE' && event.data?.payload) {
        callback(event.data.payload);
      }
    };

    this.channel.addEventListener('message', handler);
    return () => {
      this.channel?.removeEventListener('message', handler);
    };
  }
}

export const displaySync = new DisplaySyncService();
