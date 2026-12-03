'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Upload as TusUpload } from 'tus-js-client';
import { CheckCircle, FolderUp, ImageIcon, Loader2, RotateCcw, UploadCloud, X } from 'lucide-react';
import { buildVideoEntries, titleKey } from '@/lib/bulk-files';
import type { ModuleType } from '@/lib/specialisations';
import { useToast } from './Toast';

const MAX_VIDEO_BYTES = 4 * 1024 * 1024 * 1024;
const MAX_THUMBNAIL_BYTES = 5 * 1024 * 1024;
/** Cloudflare needs a multiple of 256 KiB, at least 5 MiB. */
const CHUNK_BYTES = 50 * 1024 * 1024;

export interface UploadedModule {
  id: string;
  order_index: number;
  title: string;
  duration_seconds: number | null;
  video_id: string;
  thumbnail_url?: string | null;
  module_type?: ModuleType;
  is_published: boolean;
}

type Status = 'ready' | 'uploading' | 'saving' | 'done' | 'error';

interface Item {
  key: number;
  file: File;
  thumbnail: File | null;
  title: string;
  order: string;
  selected: boolean;
  duplicate: boolean;
  status: Status;
  progress: number;
  error?: string;
}

/** What already succeeded for an item, so a retry continues instead of starting again. */
interface Progress {
  duration?: number | null;
  frame?: File | null;
  uid?: string;
  uploadUrl?: string;
  uploaded?: boolean;
}

/** Reads the duration and grabs a frame 10% in. Either is null if the browser can't decode the file. */
function probeVideo(file: File): Promise<{ duration: number | null; frame: File | null }> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    let duration: number | null = null;
    const finish = (frame: File | null) => {
      clearTimeout(timer);
      video.onerror = null;
      video.removeAttribute('src');
      URL.revokeObjectURL(url);
      resolve({ duration, frame });
    };
    const timer = setTimeout(() => finish(null), 20000);
    video.muted = true;
    video.preload = 'auto';
    video.onerror = () => finish(null);
    video.onloadeddata = () => {
      if (!Number.isFinite(video.duration) || video.duration <= 0) return finish(null);
      duration = video.duration;
      video.onseeked = () => {
        const scale = Math.min(1, 720 / video.videoHeight);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        const context = canvas.getContext('2d');
        if (!context || !canvas.width) return finish(null);
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => finish(blob && new File([blob], 'frame.jpg', { type: 'image/jpeg' })),
          'image/jpeg',
          0.85
        );
      };
      video.currentTime = duration * 0.1;
    };
    video.src = url;
  });
}

const formatSize = (bytes: number) => `${Math.round(bytes / 1024 / 1024)} MB`;

export function BulkUploader({
  moduleType,
  modules,
  onUploaded,
  onBusyChange,
}: {
  moduleType: ModuleType;
  /** Modules already in this specialisation. */
  modules: UploadedModule[];
  onUploaded: (module: UploadedModule) => void;
  /** True while there is a list the admin could lose. */
  onBusyChange: (busy: boolean) => void;
}) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [items, setItems] = useState<Item[]>([]);
  const [running, setRunning] = useState(false);
  const progressRef = useRef(new Map<number, Progress>());
  const nextKeyRef = useRef(1);
  const stopRef = useRef(false);
  const activeRef = useRef<{ tus: TusUpload; reject: (e: Error) => void } | null>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const filesInputRef = useRef<HTMLInputElement>(null);

  const busy = running || items.some((i) => i.status !== 'done');
  useEffect(() => onBusyChange(busy), [busy, onBusyChange]);

  useEffect(() => {
    if (!running) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [running]);

  // Leaving the Videos tab unmounts this component: stop the transfer.
  useEffect(
    () => () => {
      stopRef.current = true;
      void activeRef.current?.tus.abort();
    },
    []
  );

  const patch = (key: number, changes: Partial<Item>) =>
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, ...changes } : i)));

  const addFiles = (files: File[]) => {
    const entries = buildVideoEntries(files);
    if (entries.length === 0) {
      showToast(t('bulk.none'), 'error');
      return;
    }
    const existing = new Set([...modules, ...items].map((m) => titleKey(m.title)));
    let order = Math.max(0, ...modules.map((m) => m.order_index), ...items.map((i) => Number(i.order) || 0));

    const added = entries.map(({ file, title, thumbnail }): Item => {
      const duplicate = existing.has(titleKey(title));
      const tooLarge = file.size > MAX_VIDEO_BYTES;
      const selected = !duplicate && !tooLarge;
      return {
        key: nextKeyRef.current++,
        file,
        thumbnail: thumbnail && thumbnail.size <= MAX_THUMBNAIL_BYTES ? thumbnail : null,
        title,
        order: selected ? String(++order) : '',
        selected,
        duplicate,
        status: tooLarge ? 'error' : 'ready',
        progress: 0,
        error: tooLarge ? t('videos.upload.error.size') : undefined,
      };
    });
    setItems((prev) => [...prev, ...added]);
  };

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length > 0) addFiles(files);
  };

  const toggle = (item: Item) => {
    const highest = Math.max(0, ...modules.map((m) => m.order_index), ...items.map((i) => Number(i.order) || 0));
    patch(item.key, {
      selected: !item.selected,
      order: !item.selected && !item.order ? String(highest + 1) : item.order,
    });
  };

  const transfer = (item: Item, done: Progress) =>
    new Promise<void>((resolve, reject) => {
      const tus = new TusUpload(item.file, {
        uploadUrl: done.uploadUrl,
        chunkSize: CHUNK_BYTES,
        retryDelays: [0, 3000, 5000, 10000, 20000],
        storeFingerprintForResuming: false,
        onProgress: (sent, total) => patch(item.key, { progress: Math.floor((sent / total) * 100) }),
        onSuccess: () => resolve(),
        onError: (err) => {
          // The slot is gone (expired or rejected): the next attempt needs a new one.
          const status = 'originalResponse' in err ? err.originalResponse?.getStatus() : undefined;
          if (status && status >= 400 && status < 500 && status !== 429) done.uploadUrl = undefined;
          reject(err);
        },
      });
      activeRef.current = { tus, reject };
      tus.start();
    }).finally(() => {
      activeRef.current = null;
    });

  const discard = (uid: string) =>
    fetch(`/api/admin/upload-url?uid=${uid}`, { method: 'DELETE' }).catch(() => undefined);

  const uploadOne = async (item: Item) => {
    const done = progressRef.current.get(item.key) ?? {};
    progressRef.current.set(item.key, done);
    patch(item.key, { status: 'uploading', error: undefined });

    if (done.duration === undefined) Object.assign(done, await probeVideo(item.file));

    if (!done.uploaded) {
      if (!done.uploadUrl) {
        if (done.uid) void discard(done.uid);
        const res = await fetch('/api/admin/upload-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            uploadLength: item.file.size,
            name: item.title.trim(),
            durationSeconds: done.duration,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || t('videos.upload.error.failed'));
        done.uid = data.uid;
        done.uploadUrl = data.uploadUrl;
      }
      if (stopRef.current) throw new Error(t('bulk.stopped'));
      await transfer(item, done);
      done.uploaded = true;
    }

    patch(item.key, { status: 'saving', progress: 100 });
    const res = await fetch('/api/admin/modules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: item.title.trim(),
        order_index: Number(item.order),
        video_id: done.uid,
        duration_seconds: done.duration ? Math.round(done.duration) : null,
        module_type: moduleType,
        is_published: false,
      }),
    });
    const data = await res.json();
    if (res.status === 409) throw new Error(t('videos.form.order.duplicate'));
    if (!res.ok) throw new Error(data.error || t('toast.error.generic'));
    let saved: UploadedModule = data.module;

    // The video is saved; a thumbnail problem must not make it look failed.
    let thumbnailFailed = false;
    const thumbnail = item.thumbnail ?? done.frame;
    if (thumbnail) {
      const body = new FormData();
      body.append('file', thumbnail);
      try {
        const tr = await fetch(`/api/admin/modules/${saved.id}/thumbnail`, { method: 'POST', body });
        if (tr.ok) saved = (await tr.json()).module;
        else thumbnailFailed = true;
      } catch {
        thumbnailFailed = true;
      }
    }

    progressRef.current.delete(item.key);
    patch(item.key, {
      status: 'done',
      error: thumbnailFailed ? t('bulk.thumbnail.failed') : undefined,
    });
    onUploaded(saved);
  };

  const pending = items.filter((i) => i.selected && i.status !== 'done');

  const start = async () => {
    const taken = new Set(modules.map((m) => m.order_index));
    let valid = true;
    for (const item of pending) {
      const order = Number(item.order);
      let error: string | undefined;
      if (!item.title.trim() || !/^-?\d+$/.test(item.order.trim())) error = t('modal.error.required');
      else if (taken.has(order)) error = t('videos.form.order.duplicate');
      taken.add(order);
      if (error) {
        valid = false;
        patch(item.key, { status: 'error', error });
      }
    }
    if (!valid) {
      showToast(t('bulk.invalid'), 'error');
      return;
    }

    stopRef.current = false;
    setRunning(true);
    let failed = 0;
    // One at a time: a single transfer already uses the whole connection.
    for (const item of pending) {
      if (stopRef.current) break;
      try {
        await uploadOne(item);
      } catch (err) {
        failed++;
        const message = err instanceof Error ? err.message : '';
        patch(item.key, {
          status: 'error',
          error: stopRef.current ? t('bulk.stopped') : message.slice(0, 160) || t('videos.upload.error.failed'),
        });
      }
    }
    setRunning(false);
    if (stopRef.current) return;
    showToast(failed ? t('bulk.finished.errors', { count: failed }) : t('bulk.finished'), failed ? 'error' : 'success');
  };

  const stop = () => {
    stopRef.current = true;
    const active = activeRef.current;
    if (!active) return;
    void active.tus.abort();
    active.reject(new Error(t('bulk.stopped')));
  };

  const remove = (item: Item) => {
    const uid = progressRef.current.get(item.key)?.uid;
    if (uid) void discard(uid);
    progressRef.current.delete(item.key);
    setItems((prev) => prev.filter((i) => i.key !== item.key));
  };

  const clear = () => items.forEach(remove);

  const totalBytes = pending.reduce((sum, i) => sum + i.file.size, 0);
  const doneCount = items.filter((i) => i.status === 'done').length;

  return (
    <div className="border-2 border-dashed border-card-border rounded-3xl p-6 bg-white space-y-4">
      {/* webkitdirectory is not in React's types but is supported by all current desktop browsers */}
      <input
        ref={folderInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={onPick}
        {...({ webkitdirectory: '' } as Record<string, string>)}
      />
      <input
        ref={filesInputRef}
        type="file"
        multiple
        accept="video/mp4,video/quicktime,.mp4,.mov,image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={onPick}
      />

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={running}
          onClick={() => folderInputRef.current?.click()}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-silver-blue text-white rounded-full text-sm font-semibold hover:bg-silver-blue-hover transition-colors disabled:opacity-50"
        >
          <FolderUp className="w-4 h-4" />
          {t('bulk.folder')}
        </button>
        <button
          type="button"
          disabled={running}
          onClick={() => filesInputRef.current?.click()}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-input-border text-sm font-semibold text-cherry-brown hover:bg-snow-white transition-colors disabled:opacity-50"
        >
          <UploadCloud className="w-4 h-4" />
          {t('bulk.files')}
        </button>
        <p className="text-xs text-muted-fg">{t('bulk.hint')}</p>
      </div>

      {items.length > 0 && (
        <>
          <div className="max-h-[420px] overflow-auto border border-card-border rounded-xl divide-y divide-beige-skin/50">
            {items.map((item) => {
              const locked = running || item.status === 'done';
              return (
                <div key={item.key} className={`flex items-center gap-3 px-3 py-2 ${item.selected ? '' : 'opacity-60'}`}>
                  <input
                    type="checkbox"
                    aria-label={item.title}
                    checked={item.selected}
                    disabled={locked || item.file.size > MAX_VIDEO_BYTES}
                    onChange={() => toggle(item)}
                  />
                  <input
                    type="number"
                    aria-label={t('videos.form.order')}
                    value={item.order}
                    disabled={locked || !item.selected}
                    onChange={(e) => patch(item.key, { order: e.target.value })}
                    className="w-16 px-2 py-1 rounded-lg border border-input-border text-sm"
                  />
                  <div className="flex-1 min-w-[180px]">
                    <input
                      type="text"
                      aria-label={t('videos.form.title')}
                      value={item.title}
                      disabled={locked || !item.selected}
                      onChange={(e) => patch(item.key, { title: e.target.value })}
                      className="w-full px-2 py-1 rounded-lg border border-input-border text-sm"
                    />
                    <p className="mt-0.5 text-xs text-muted-fg flex items-center gap-2">
                      {formatSize(item.file.size)}
                      {item.thumbnail && <ImageIcon className="w-3.5 h-3.5 text-silver-blue" aria-label={t('videos.col.thumbnail')} />}
                      {item.duplicate && <span className="text-status-pending">{t('bulk.duplicate')}</span>}
                      {item.error && <span className="text-destructive">{item.error}</span>}
                    </p>
                  </div>
                  <div className="w-28 text-xs text-right text-muted-fg">
                    {item.status === 'uploading' && (
                      <>
                        <span>{item.progress}%</span>
                        <div className="h-1.5 mt-1 bg-beige-skin/30 rounded-full overflow-hidden">
                          <div className="h-full bg-silver-blue" style={{ width: `${item.progress}%` }} />
                        </div>
                      </>
                    )}
                    {item.status === 'saving' && <Loader2 className="w-4 h-4 animate-spin inline text-silver-blue" />}
                    {item.status === 'done' && <CheckCircle className="w-4 h-4 inline text-status-active" />}
                    {item.status === 'error' && <RotateCcw className="w-4 h-4 inline text-destructive" />}
                  </div>
                  <button
                    type="button"
                    aria-label={t('videos.thumbnail.remove')}
                    disabled={running}
                    onClick={() => remove(item)}
                    className="p-1 rounded hover:bg-snow-white disabled:opacity-30"
                  >
                    <X className="w-4 h-4 text-muted-fg" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-fg">
              {t('bulk.summary', { done: doneCount, pending: pending.length, size: formatSize(totalBytes) })}
            </p>
            <div className="flex gap-3">
              {running ? (
                <button
                  type="button"
                  onClick={stop}
                  className="px-5 py-2 text-sm font-semibold rounded-full text-white bg-destructive hover:bg-destructive-hover"
                >
                  {t('bulk.stop')}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={clear}
                    className="px-5 py-2 text-sm font-semibold rounded-full border border-input-border text-cherry-brown hover:bg-snow-white"
                  >
                    {t('bulk.clear')}
                  </button>
                  <button
                    type="button"
                    disabled={pending.length === 0}
                    onClick={start}
                    className="px-5 py-2 text-sm font-semibold rounded-full text-white bg-silver-blue hover:bg-silver-blue-hover disabled:opacity-50"
                  >
                    {t('bulk.start', { count: pending.length })}
                  </button>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
