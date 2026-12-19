import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import type {
  PhotoMode,
  Template,
  CapturedPhoto,
  FinalPhoto,
  PhotoEditState,
  StickerItem,
  TextOverlayItem,
  Session,
  PrintJob
} from '../types';
import { api } from '../services/api';
import { queueBridge, type RemoteQueueItem } from '../services/queueBridge';

export interface ActiveQueueContext {
  queueId: string;
  queueNumber: string;
  customerName: string;
  itemIndex: number;
  totalItems: number;
  url: string;
  pin: string;
}
import { useLanguage } from './LanguageContext';
import { wsClient } from '../services/websocket';

export type KioskScreen =
  | 'HOME'
  | 'MODE_SELECT'
  | 'TEMPLATE_SELECT'
  | 'CAMERA'
  | 'PHOTO_SELECT'
  | 'PHOTO_EDIT'
  | 'FINAL_PREVIEW'
  | 'PRINT_DOWNLOAD'
  | 'COMPLETE';

interface KioskContextType {
  screen: KioskScreen;
  setScreen: (screen: KioskScreen) => void;
  session: Session | null;
  mode: PhotoMode;
  setMode: (mode: PhotoMode) => void;
  template: Template | null;
  setTemplate: (tpl: Template | null) => void;
  capturedPhotos: CapturedPhoto[];
  finalPhoto: FinalPhoto | null;
  editState: PhotoEditState;
  setEditState: React.Dispatch<React.SetStateAction<PhotoEditState>>;
  stickers: StickerItem[];
  setStickers: React.Dispatch<React.SetStateAction<StickerItem[]>>;
  textOverlays: TextOverlayItem[];
  setTextOverlays: React.Dispatch<React.SetStateAction<TextOverlayItem[]>>;
  copies: number;
  setCopies: (num: number) => void;
  slotAssignments: number[];
  setSlotAssignments: React.Dispatch<React.SetStateAction<number[]>>;
  isLoading: boolean;
  syncProgress: { synced: number; total: number } | null;
  skipCameraSync: () => void;
  error: string | null;
  setError: (err: string | null) => void;
  // Session Actions
  activeQueue: ActiveQueueContext | null;
  startSessionFromQueue: (queue: RemoteQueueItem, itemIndex: number, url: string, pin: string) => Promise<void>;
  clearActiveQueue: () => void;
  startNewSession: () => Promise<void>;
  confirmMode: (mode: PhotoMode) => Promise<void>;
  confirmTemplate: (tpl: Template) => Promise<void>;
  addCapturedPhoto: (shotIndex: number, imageBase64: string, isPreview?: boolean) => Promise<CapturedPhoto>;
  retakeSingleShot: (photoId: number) => Promise<void>;
  retakeAllShots: () => Promise<void>;
  reorderCapturedPhotos: (fromIndex: number, toIndex: number) => void;
  composeFinalPhoto: () => Promise<void>;
  resetToHome: () => void;
}

const defaultEditState: PhotoEditState = {
  filter: 'original',
  brightness: 1.0,
  contrast: 1.0,
  saturation: 1.0,
  rotation: 0
};

export const PREVIEW_PENDING_FILENAME = '__preview_pending__.jpg';

const KioskContext = createContext<KioskContextType | undefined>(undefined);

export const KioskProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { language } = useLanguage();
  const [screen, setScreen] = useState<KioskScreen>('HOME');
  const [session, setSession] = useState<Session | null>(null);
  const [mode, setMode] = useState<PhotoMode>('strip');
  const [template, setTemplate] = useState<Template | null>(null);
  const [capturedPhotos, setCapturedPhotos] = useState<CapturedPhoto[]>([]);
  const [finalPhoto, setFinalPhoto] = useState<FinalPhoto | null>(null);
  const [editState, setEditState] = useState<PhotoEditState>(defaultEditState);
  const [stickers, setStickers] = useState<StickerItem[]>([]);
  const [textOverlays, setTextOverlays] = useState<TextOverlayItem[]>([]);
  const [copies, setCopies] = useState<number>(1);
  const [slotAssignments, setSlotAssignments] = useState<number[]>([]);
  const [activeQueue, setActiveQueue] = useState<ActiveQueueContext | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [syncProgress, setSyncProgress] = useState<{ synced: number; total: number } | null>(null);
  const skipSyncRef = useRef(false);
  const startingSessionRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const skipCameraSync = useCallback(() => {
    skipSyncRef.current = true;
  }, []);

  // Inactivity timeout reference
  const idleTimerRef = useRef<number | null>(null);

  // Reset inactivity timer on touch/click/keyboard/camera activity (paused while composing)
  const resetIdleTimer = useCallback(() => {
    if (idleTimerRef.current) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (screen !== 'HOME' && !isLoading) {
      idleTimerRef.current = window.setTimeout(() => {
        console.log('Session timed out due to customer inactivity');
        resetToHome();
      }, 180 * 1000); // 3 minutes timeout
    }
  }, [screen, isLoading]);

  useEffect(() => {
    resetIdleTimer();
    const handleUserActivity = () => resetIdleTimer();
    window.addEventListener('touchstart', handleUserActivity);
    window.addEventListener('mousedown', handleUserActivity);
    window.addEventListener('keydown', handleUserActivity);
    return () => {
      window.removeEventListener('touchstart', handleUserActivity);
      window.removeEventListener('mousedown', handleUserActivity);
      window.removeEventListener('keydown', handleUserActivity);
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    };
  }, [resetIdleTimer]);

  // Connect WebSocket for live events
  useEffect(() => {
    wsClient.connect();
  }, []);

  // Listen for WebSocket photo_captured & photo_upgraded events
  useEffect(() => {
    const unsubscribe = wsClient.on('photo_captured', (payload: any) => {
      if (!session || payload.sessionId !== session.id) return;

      const newPhoto: CapturedPhoto = {
        id: payload.photoId,
        session_id: payload.sessionId,
        shot_index: payload.shotIndex,
        file_path: payload.filePath,
        original_filename: payload.originalFilename || (payload.filePath ? payload.filePath.split('/').pop() : 'canon_shot.jpg'),
        width: payload.width || 1920,
        height: payload.height || 1080,
        is_selected: 1,
        sort_order: payload.shotIndex,
        dataUrl: payload.dataUrl || payload.filePath,
        created_at: new Date().toISOString()
      };

      setCapturedPhotos((prev) => {
        const filtered = prev.filter((p) => p.shot_index !== payload.shotIndex && p.id !== payload.photoId);
        return [...filtered, newPhoto].sort((a, b) => a.shot_index - b.shot_index);
      });
      resetIdleTimer();
    });

    const unsubUpgraded = wsClient.on('photo_upgraded', (payload: any) => {
      if (!session || payload.sessionId !== session.id) return;

      setCapturedPhotos((prev) =>
        prev.map((p) =>
          p.id === payload.photoId || p.shot_index === payload.shotIndex
            ? {
                ...p,
                file_path: payload.filePath,
                original_filename: payload.originalFilename || p.original_filename,
                width: payload.width || p.width,
                height: payload.height || p.height,
                dataUrl: payload.dataUrl || p.dataUrl
              }
            : p
        )
      );
      resetIdleTimer();
    });

    return () => {
      unsubscribe();
      unsubUpgraded();
    };
  }, [session]);

  const startSessionFromQueue = async (
    queue: RemoteQueueItem,
    itemIndex: number,
    url: string,
    pin: string
  ) => {
    if (startingSessionRef.current) return;
    startingSessionRef.current = true;
    setIsLoading(true);
    setError(null);
    try {
      const items = queue.templateItems?.length
        ? queue.templateItems
        : [{ templateId: queue.templateId, templateName: queue.templateName, copies: queue.copies }];
      const targetItem = items[itemIndex] || items[0];

      const templates = await api.getTemplates();
      const matchedTpl = templates.find((tpl) => tpl.id === targetItem.templateId);
      if (!matchedTpl) {
        throw new Error(`Template #${targetItem.templateId} (${targetItem.templateName}) not found on this booth`);
      }

      const newSession = await api.createSession('strip', language, 4);
      setSession(newSession);
      setCapturedPhotos([]);
      setFinalPhoto(null);
      setEditState(defaultEditState);
      setStickers([]);
      setTextOverlays([]);
      setCopies(Math.max(1, targetItem.copies || 1));

      setActiveQueue({
        queueId: queue.queueId,
        queueNumber: queue.queueNumber,
        customerName: queue.customerName,
        itemIndex,
        totalItems: items.length,
        url,
        pin
      });

      if (queue.status === 'waiting') {
        queueBridge.updateStatus(url, pin, queue.queueId, 'shooting').catch(() => {});
      }

      await confirmTemplate(matchedTpl, newSession);
    } catch (err: any) {
      setError(err?.message || 'Could not start queue session');
    } finally {
      startingSessionRef.current = false;
      setIsLoading(false);
    }
  };

  // 1. Start new session - goes directly to Template Selection (guarded against double-tap)
  const startNewSession = async () => {
    if (startingSessionRef.current) return;
    setActiveQueue(null);
    startingSessionRef.current = true;
    setIsLoading(true);
    setError(null);
    try {
      const newSession = await api.createSession('strip', language, 4);
      setSession(newSession);
      setCapturedPhotos([]);
      setFinalPhoto(null);
      setEditState(defaultEditState);
      setStickers([]);
      setTextOverlays([]);
      setCopies(1);
      setSlotAssignments([]);
      setScreen('TEMPLATE_SELECT');
    } catch (err: any) {
      setError(err?.message || 'Could not start new session');
    } finally {
      startingSessionRef.current = false;
      setIsLoading(false);
    }
  };

  // 2. Select & confirm mode
  const confirmMode = async (selectedMode: PhotoMode) => {
    setMode(selectedMode);
    if (!session) return;

    let photoCount = 4;
    if (selectedMode === 'single') photoCount = 1;
    if (selectedMode === 'group') photoCount = 3;

    try {
      await api.updateSession(session.id, { mode: selectedMode, photo_count: photoCount });
      setScreen('TEMPLATE_SELECT');
    } catch (err: any) {
      setError(err?.message || 'Could not update session mode');
      setScreen('TEMPLATE_SELECT');
    }
  };

  // 3. Select & confirm template
  const confirmTemplate = async (selectedTemplate: Template, sessionOverride?: Session | null) => {
    setTemplate(selectedTemplate);

    let shotCount = 4;
    let initialSlots: number[] = [];
    try {
      const slots = JSON.parse(selectedTemplate.photo_slots_json);
      const indices = new Set(slots.map((s: any) => s.shotIndex !== undefined ? s.shotIndex : null));
      indices.delete(null);
      shotCount = indices.size > 0 ? indices.size : Math.min(slots.length, 4);
      initialSlots = slots.map((s: any, idx: number) => s.shotIndex !== undefined ? s.shotIndex : idx);
    } catch {
      shotCount = 4;
      initialSlots = [0, 1, 2, 0, 1, 2];
    }

    setSlotAssignments(initialSlots);
    setMode(selectedTemplate.layout_type as any);

    const targetSession = sessionOverride !== undefined ? sessionOverride : session;
    if (targetSession) {
      setSession((prev) => prev ? {
        ...prev,
        template_id: selectedTemplate.id,
        photo_count: shotCount,
        mode: selectedTemplate.layout_type as any
      } : null);

      try {
        await api.updateSession(targetSession.id, {
          templateId: selectedTemplate.id,
          photo_count: shotCount,
          mode: selectedTemplate.layout_type as any
        });
      } catch (e) {
        console.warn(e);
      }
    }
    setScreen('CAMERA');
  };

  // 4. Save captured shot (or fast preview awaiting camera upgrade)
  const addCapturedPhoto = async (
    shotIndex: number,
    imageBase64: string,
    isPreview: boolean = false
  ): Promise<CapturedPhoto> => {
    if (!session) throw new Error('No active session');

    const photo = await api.uploadCapturedPhoto(session.id, shotIndex, imageBase64, undefined, undefined, isPreview);
    // Attach in-memory base64 for instant preview responsiveness
    const photoWithPreview: CapturedPhoto = {
      ...photo,
      dataUrl: imageBase64
    };

    setCapturedPhotos((prev) => {
      const filtered = prev.filter((p) => p.shot_index !== shotIndex);
      return [...filtered, photoWithPreview].sort((a, b) => a.shot_index - b.shot_index);
    });

    return photoWithPreview;
  };

  // 5. Retake single shot
  const retakeSingleShot = async (photoId: number) => {
    try {
      await api.deletePhoto(photoId);
      setCapturedPhotos((prev) => prev.filter((p) => p.id !== photoId));
      setScreen('CAMERA');
    } catch (err: any) {
      setError(err?.message || 'Could not retake photo');
    }
  };

  // 6. Retake all shots
  const retakeAllShots = async () => {
    for (const p of capturedPhotos) {
      try {
        await api.deletePhoto(p.id);
      } catch {
        // ignore
      }
    }
    setCapturedPhotos([]);
    setScreen('CAMERA');
  };

  // 7. Reorder captured photos
  const reorderCapturedPhotos = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || toIndex >= capturedPhotos.length) return;

    const updated = [...capturedPhotos];
    const [moved] = updated.splice(fromIndex, 1);
    updated.splice(toIndex, 0, moved);

    const reorderedWithOrders = updated.map((p, idx) => ({
      ...p,
      sort_order: idx
    }));

    setCapturedPhotos(reorderedWithOrders);

    // Sync to backend asynchronously
    api.reorderPhotos(
      reorderedWithOrders.map((p) => ({ id: p.id, sortOrder: p.sort_order }))
    ).catch(console.warn);
  };

  // 8. Compose final high-resolution print image (wait for pending 24MP camera upgrades first)
  const composeFinalPhoto = async () => {
    if (!session) return;
    setIsLoading(true);
    setError(null);
    skipSyncRef.current = false;

    try {
      const deadline = Date.now() + 25_000;
      while (!skipSyncRef.current && Date.now() < deadline) {
        const latest = await api.getSessionPhotos(session.id);
        const selected = latest.filter((p) => p.is_selected === 1);
        const pendingCount = selected.filter((p) => p.original_filename === PREVIEW_PENDING_FILENAME).length;
        if (pendingCount === 0) {
          setCapturedPhotos(latest);
          break;
        }
        setSyncProgress({ synced: selected.length - pendingCount, total: selected.length });
        await new Promise((r) => setTimeout(r, 450));
      }
      setSyncProgress(null);

      const final = await api.composePhoto({
        sessionId: session.id,
        templateId: template?.id || session.template_id || 1,
        mode,
        editOptions: editState,
        stickers,
        textOverlays,
        slotAssignments,
        copies,
        autoPrint: true,
        mirror: localStorage.getItem('ischool_kiosk_mirror') !== 'false'
      });

      setFinalPhoto(final);
      setScreen('PRINT_DOWNLOAD');
    } catch (err: any) {
      setError(err?.message || 'Composition failed. Please try again.');
    } finally {
      setSyncProgress(null);
      setIsLoading(false);
    }
  };

  // 9. Reset session and return home safely
  const resetToHome = () => {
    if (activeQueue && (screen === 'PRINT_DOWNLOAD' || screen === 'COMPLETE')) {
      if (activeQueue.itemIndex + 1 >= activeQueue.totalItems) {
        queueBridge.updateStatus(activeQueue.url, activeQueue.pin, activeQueue.queueId, 'completed').catch(() => {});
        setActiveQueue(null);
      } else {
        setActiveQueue({ ...activeQueue, itemIndex: activeQueue.itemIndex + 1 });
      }
    }
    if (session) {
      api.resetSession(session.id).catch(() => {});
    }
    skipSyncRef.current = true;
    setSyncProgress(null);
    setSession(null);
    setCapturedPhotos([]);
    setFinalPhoto(null);
    setEditState(defaultEditState);
    setStickers([]);
    setTextOverlays([]);
    setError(null);
    setIsLoading(false);
    setScreen('HOME');
  };

  return (
    <KioskContext.Provider
      value={{
        screen,
        setScreen,
        session,
        mode,
        setMode,
        template,
        setTemplate,
        capturedPhotos,
        finalPhoto,
        editState,
        setEditState,
        stickers,
        setStickers,
        textOverlays,
        setTextOverlays,
        copies,
        setCopies,
        slotAssignments,
        setSlotAssignments,
        isLoading,
        syncProgress,
        skipCameraSync,
        error,
        setError,
        activeQueue,
        startSessionFromQueue,
        clearActiveQueue: () => setActiveQueue(null),
        startNewSession,
        confirmMode,
        confirmTemplate,
        addCapturedPhoto,
        retakeSingleShot,
        retakeAllShots,
        reorderCapturedPhotos,
        composeFinalPhoto,
        resetToHome
      }}
    >
      {children}
    </KioskContext.Provider>
  );
};

export const useKiosk = (): KioskContextType => {
  const context = useContext(KioskContext);
  if (!context) {
    throw new Error('useKiosk must be used within a KioskProvider');
  }
  return context;
};
