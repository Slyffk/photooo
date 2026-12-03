export const PREFERRED_CAMERA_STORAGE_KEY = 'ischool_selected_camera_id';

export function isVirtualCameraLabel(label: string): boolean {
  const lower = label.toLowerCase();
  return lower.includes('obs') || lower.includes('virtual') || lower.includes('snap camera');
}

export function pickPreferredCameraId(
  devices: VideoDeviceInfo[],
  preferredId?: string | null
): string {
  const valid = devices.filter(
    (d) => d.deviceId && d.deviceId !== 'simulated-camera' && !d.deviceId.startsWith('camera-')
  );
  if (valid.length === 0) return '';
  if (preferredId && valid.some((d) => d.deviceId === preferredId)) {
    return preferredId;
  }
  const physical = valid.find((d) => !isVirtualCameraLabel(d.label));
  return physical?.deviceId || valid[0].deviceId;
}

export interface VideoDeviceInfo {
  deviceId: string;
  label: string;
}

export interface CameraStreamResult {
  success: boolean;
  isSimulated: boolean;
  devices: VideoDeviceInfo[];
  activeDeviceId?: string;
  error?: string;
  permissionDenied?: boolean;
}

export class CameraAdapter {
  private stream: MediaStream | null = null;
  private videoElement: HTMLVideoElement | null = null;
  private canvasElement: HTMLCanvasElement | null = null;
  private simulatedInterval: number | null = null;
  private isSimulated = false;
  private streamEpoch = 0;
  private pendingStart: Promise<CameraStreamResult> | null = null;

  /**
   * Enumerate available video input devices
   */
  async listVideoDevices(): Promise<VideoDeviceInfo[]> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      return [{ deviceId: 'simulated-camera', label: 'Simulated Studio Camera (Kiosk Test)' }];
    }

    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoDevices = devices
        .filter((d) => d.kind === 'videoinput')
        .map((d, index) => ({
          deviceId: d.deviceId || '',
          label: d.label || `Camera ${index + 1}`
        }));

      return videoDevices;
    } catch (err) {
      console.warn('Could not enumerate video devices:', err);
      return [];
    }
  }

  private releaseActiveMedia(): void {
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }

    if (this.simulatedInterval) {
      clearInterval(this.simulatedInterval);
      this.simulatedInterval = null;
    }

    if (this.videoElement) {
      this.videoElement.srcObject = null;
    }

    this.isSimulated = false;
  }

  /**
   * Start video stream with WebRTC getUserMedia, serialized across concurrent/StrictMode mounts
   */
  async startStream(
    videoEl: HTMLVideoElement,
    deviceId?: string,
    idealWidth = 1920,
    idealHeight = 1080
  ): Promise<CameraStreamResult> {
    const myEpoch = ++this.streamEpoch;

    // Wait for any in-flight getUserMedia call to finish/release before touching hardware again
    while (this.pendingStart) {
      await this.pendingStart.catch(() => {});
    }

    if (myEpoch !== this.streamEpoch) {
      return { success: false, isSimulated: false, devices: [] };
    }

    this.releaseActiveMedia();
    this.videoElement = videoEl;

    if (deviceId === 'simulated-camera') {
      this.startSimulatedFeed(videoEl, idealWidth, idealHeight);
      return {
        success: true,
        isSimulated: true,
        devices: [{ deviceId: 'simulated-camera', label: 'Simulated Studio Camera' }]
      };
    }

    const savedId =
      typeof localStorage !== 'undefined'
        ? localStorage.getItem(PREFERRED_CAMERA_STORAGE_KEY)
        : null;
    const validSavedId = savedId && !savedId.startsWith('camera-') ? savedId : undefined;
    const requestedId =
      deviceId && deviceId !== 'auto' && deviceId !== 'default-webcam' && !deviceId.startsWith('camera-')
        ? deviceId
        : validSavedId;

    const runPromise = (async (): Promise<CameraStreamResult> => {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error('WebRTC getUserMedia not supported in this browser environment');
        }

        const initialDevices = await this.listVideoDevices();
        if (myEpoch !== this.streamEpoch) {
          return { success: false, isSimulated: false, devices: [] };
        }

        const chosenId = requestedId || pickPreferredCameraId(initialDevices);
        const candidateIds: Array<string | undefined> = [];
        if (chosenId) candidateIds.push(chosenId);
        for (const d of initialDevices) {
          if (
            d.deviceId &&
            d.deviceId !== 'simulated-camera' &&
            !d.deviceId.startsWith('camera-') &&
            d.deviceId !== chosenId &&
            !isVirtualCameraLabel(d.label)
          ) {
            candidateIds.push(d.deviceId);
          }
        }
        if (candidateIds.length === 0) candidateIds.push(undefined);

        let stream: MediaStream | null = null;
        let lastErr: any = null;

        for (const cid of candidateIds) {
          if (myEpoch !== this.streamEpoch) {
            return { success: false, isSimulated: false, devices: [] };
          }
          try {
            const videoConstraints: MediaTrackConstraints = {
              width: { ideal: idealWidth },
              height: { ideal: idealHeight }
            };
            if (cid) {
              videoConstraints.deviceId = { exact: cid };
            }
            const candidateStream = await navigator.mediaDevices.getUserMedia({
              audio: false,
              video: videoConstraints
            });
            if (myEpoch !== this.streamEpoch) {
              candidateStream.getTracks().forEach((t) => t.stop());
              return { success: false, isSimulated: false, devices: [] };
            }
            stream = candidateStream;
            break;
          } catch (attemptErr: any) {
            lastErr = attemptErr;
            if (attemptErr?.name === 'NotAllowedError' || attemptErr?.name === 'PermissionDeniedError') {
              throw attemptErr;
            }
          }
        }

        if (!stream) {
          if (myEpoch !== this.streamEpoch) {
            return { success: false, isSimulated: false, devices: [] };
          }
          try {
            const fallbackStream = await navigator.mediaDevices.getUserMedia({
              audio: false,
              video: true
            });
            if (myEpoch !== this.streamEpoch) {
              fallbackStream.getTracks().forEach((t) => t.stop());
              return { success: false, isSimulated: false, devices: [] };
            }
            stream = fallbackStream;
          } catch (basicErr) {
            throw lastErr || basicErr;
          }
        }

        this.stream = stream;
        videoEl.srcObject = stream;
        await videoEl.play().catch(() => {});
        if (myEpoch !== this.streamEpoch) {
          this.releaseActiveMedia();
          return { success: false, isSimulated: false, devices: [] };
        }
        this.isSimulated = false;

        const devices = await this.listVideoDevices();
        const activeTrack = stream.getVideoTracks()[0];
        const activeSettings = activeTrack ? activeTrack.getSettings() : undefined;
        const activeDeviceId = activeSettings?.deviceId || (devices[0]?.deviceId ?? '');
        if (activeDeviceId && typeof localStorage !== 'undefined') {
          localStorage.setItem(PREFERRED_CAMERA_STORAGE_KEY, activeDeviceId);
        }

        return {
          success: true,
          isSimulated: false,
          devices: devices.length > 0 ? devices : [{ deviceId: activeDeviceId, label: activeTrack?.label || 'USB Camera' }],
          activeDeviceId
        };
      } catch (err: any) {
        if (myEpoch !== this.streamEpoch) {
          return { success: false, isSimulated: false, devices: [] };
        }
        console.warn('Real camera error:', err);

        const isPermissionDenied =
          err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';

        this.startSimulatedFeed(videoEl, idealWidth, idealHeight);

        return {
          success: false,
          isSimulated: true,
          devices: [{ deviceId: 'simulated-camera', label: 'Simulated Studio Camera (Fallback)' }],
          error: err?.message || 'Camera access failed',
          permissionDenied: isPermissionDenied
        };
      }
    })();

    this.pendingStart = runPromise;
    try {
      return await runPromise;
    } finally {
      if (this.pendingStart === runPromise) {
        this.pendingStart = null;
      }
    }
  }

  /**
   * Capture current frame from live stream or simulated feed as JPEG base64 Data URL
   */
  captureFrame(
    mirror: boolean = true,
    options?: { maxWidth?: number; quality?: number; mimeType?: 'image/jpeg' | 'image/png' }
  ): string {
    if (!this.canvasElement) {
      this.canvasElement = document.createElement('canvas');
    }

    const canvas = this.canvasElement;
    const video = this.videoElement;

    if (!video) {
      throw new Error('Video element not initialized for capture');
    }

    const srcWidth = video.videoWidth || 1920;
    const srcHeight = video.videoHeight || 1080;
    const maxWidth = options?.maxWidth;
    const width = maxWidth && srcWidth > maxWidth ? maxWidth : srcWidth;
    const height = maxWidth && srcWidth > maxWidth ? Math.round((srcHeight / srcWidth) * maxWidth) : srcHeight;

    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to get 2D canvas context');
    }

    ctx.save();
    if (mirror) {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, width, height);
    ctx.restore();

    return canvas.toDataURL(options?.mimeType || 'image/png', options?.quality);
  }

  /**
   * Stop active camera stream and release hardware
   */
  stopStream(): void {
    this.streamEpoch++;
    this.releaseActiveMedia();
  }

  getIsSimulated(): boolean {
    return this.isSimulated;
  }

  getStream(): MediaStream | null {
    return this.stream;
  }

  /**
   * Real-time canvas-driven studio simulator generator
   */
  private startSimulatedFeed(videoEl: HTMLVideoElement, width = 1280, height = 720): void {
    this.isSimulated = true;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;

    let frame = 0;
    const drawSimulatedFrame = () => {
      frame++;
      // Warm photobooth studio backdrop gradient
      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, '#FFF5F0');
      grad.addColorStop(0.5, '#FCEADE');
      grad.addColorStop(1, '#EFEAFF');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Studio grid lines
      ctx.strokeStyle = 'rgba(0,0,0,0.03)';
      ctx.lineWidth = 1;
      for (let x = 0; x < width; x += 60) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }

      // Animated studio subject silhouette
      const time = Date.now() / 1000;
      const bob = Math.sin(time * 2) * 8;
      const centerX = width / 2;
      const centerY = height / 2 + 30 + bob;

      // Body
      ctx.fillStyle = '#C8B6A6';
      ctx.beginPath();
      ctx.ellipse(centerX, centerY + 140, 160, 100, 0, 0, Math.PI * 2);
      ctx.fill();

      // Head
      ctx.fillStyle = '#E8D5C8';
      ctx.beginPath();
      ctx.arc(centerX, centerY, 90, 0, Math.PI * 2);
      ctx.fill();

      // Hair
      ctx.fillStyle = '#4A3B32';
      ctx.beginPath();
      ctx.arc(centerX, centerY - 25, 95, Math.PI, Math.PI * 2);
      ctx.fill();

      // Happy smiling eyes
      ctx.strokeStyle = '#2D2D2D';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(centerX - 35, centerY - 10, 16, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(centerX + 35, centerY - 10, 16, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();

      // Smile
      ctx.beginPath();
      ctx.arc(centerX, centerY + 25, 32, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();

      // Cheeks
      ctx.fillStyle = 'rgba(255, 140, 160, 0.45)';
      ctx.beginPath();
      ctx.arc(centerX - 50, centerY + 15, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(centerX + 50, centerY + 15, 16, 0, Math.PI * 2);
      ctx.fill();

      // Live banner
      ctx.fillStyle = 'rgba(26, 26, 26, 0.8)';
      ctx.roundRect(width / 2 - 200, 40, 400, 46, 23);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 16px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('📷 STUDIO TEST PREVIEW (SIMULATED FEED)', width / 2, 70);

      // Live timestamp
      ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
      ctx.font = '14px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(new Date().toLocaleTimeString(), width - 30, height - 25);
    };

    const stream = (canvas as any).captureStream(30);
    this.stream = stream;
    videoEl.srcObject = stream;
    videoEl.play().catch(() => {});

    this.simulatedInterval = window.setInterval(drawSimulatedFrame, 1000 / 30);
  }
}

export class LiveClipRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private prevBlob: Blob | null = null;
  private rolloverTimer: number | null = null;
  private mimeType = '';
  private stopped = false;

  start(stream: MediaStream | null): void {
    this.stop();
    if (!stream || typeof MediaRecorder === 'undefined') return;

    this.stream = stream;
    this.stopped = false;
    this.mimeType =
      ['video/webm;codecs=vp8', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)) || '';
    this.startSegment();
    this.rolloverTimer = window.setInterval(() => {
      this.rollover();
    }, 3200);
  }

  private startSegment(): void {
    if (this.stopped || !this.stream) return;
    try {
      const rec = this.mimeType
        ? new MediaRecorder(this.stream, { mimeType: this.mimeType, videoBitsPerSecond: 2_500_000 })
        : new MediaRecorder(this.stream);
      this.chunks = [];
      this.startedAt = Date.now();
      this.recorder = rec;
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) this.chunks.push(e.data);
      };
      rec.start();
    } catch (err) {
      console.warn('LiveClipRecorder start failed:', err);
    }
  }

  private rollover(): void {
    const rec = this.recorder;
    if (!rec || rec.state !== 'recording' || this.stopped) return;
    const chunksRef = this.chunks;
    const mime = this.mimeType || 'video/webm';
    rec.onstop = () => {
      if (chunksRef.length > 0) {
        this.prevBlob = new Blob(chunksRef, { type: mime });
      }
    };
    try {
      rec.stop();
    } catch {}
    this.startSegment();
  }

  async captureClip(): Promise<Blob | null> {
    const rec = this.recorder;
    const elapsed = Date.now() - this.startedAt;

    // If current segment just started (< 1.2s) and previous 3.2s clip exists, use previous valid clip
    if (elapsed < 1200 && this.prevBlob && this.prevBlob.size > 2000) {
      return this.prevBlob;
    }

    if (!rec || rec.state !== 'recording') {
      return this.prevBlob;
    }

    const chunksRef = this.chunks;
    const mime = this.mimeType || 'video/webm';
    const blob = await new Promise<Blob | null>((resolve) => {
      rec.onstop = () => {
        const result = chunksRef.length > 0 ? new Blob(chunksRef, { type: mime }) : this.prevBlob;
        resolve(result);
      };
      try {
        rec.stop();
      } catch {
        resolve(this.prevBlob);
      }
    });

    if (blob && blob.size > 2000) {
      this.prevBlob = blob;
    }
    this.startSegment();
    return blob && blob.size > 2000 ? blob : null;
  }

  stop(): void {
    this.stopped = true;
    if (this.rolloverTimer) {
      window.clearInterval(this.rolloverTimer);
      this.rolloverTimer = null;
    }
    if (this.recorder && this.recorder.state === 'recording') {
      try {
        this.recorder.stop();
      } catch {}
    }
    this.recorder = null;
    this.chunks = [];
    this.prevBlob = null;
    this.stream = null;
  }
}

export const cameraAdapter = new CameraAdapter();
