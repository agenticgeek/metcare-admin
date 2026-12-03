'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Video, Trash2, Loader2, PlayCircle, ImageIcon, Pencil, Eye, EyeOff } from 'lucide-react';
import { AlertDialog, Modal } from './Modal';
import { useToast } from './Toast';
import { formatDuration } from '@/lib/utils';
import { MODULE_TYPES, type ModuleType } from '@/lib/specialisations';
import { BulkUploader, type UploadedModule as Module } from './BulkUploader';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const THUMBNAIL_MAX_BYTES = 5 * 1024 * 1024;

export function VideosTab() {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [modules, setModules] = useState<Module[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeType, setActiveType] = useState<ModuleType>('full-body');
  const [uploaderBusy, setUploaderBusy] = useState(false);
  const [publishTarget, setPublishTarget] = useState<boolean | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [thumbsLeft, setThumbsLeft] = useState<number | null>(null);

  // Delete State
  const [deleteTarget, setDeleteTarget] = useState<Module | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [thumbnailUploadingId, setThumbnailUploadingId] = useState<string | null>(null);
  const rowThumbnailInputRef = useRef<HTMLInputElement>(null);
  const rowThumbnailModuleIdRef = useRef<string | null>(null);

  const [editModule, setEditModule] = useState<Module | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editOrder, setEditOrder] = useState('');
  const [editModuleType, setEditModuleType] = useState<ModuleType>('full-body');
  const [editErrors, setEditErrors] = useState<{ title?: string; order?: string; moduleType?: string }>({});
  const [savingEdit, setSavingEdit] = useState(false);

  const fetchModules = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/modules');
      if (res.ok) {
        const data = await res.json();
        setModules(data.modules || []);
      }
    } catch (err) {
      console.error('Failed to fetch modules:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchModules();
  }, [fetchModules]);

  const handleUploaded = useCallback((saved: Module) => {
    setModules((prev) => [...prev.filter((m) => m.id !== saved.id), saved].sort((a, b) => a.order_index - b.order_index));
  }, []);

  const handleTogglePublished = async (m: Module) => {
    setTogglingId(m.id);
    try {
      const res = await fetch(`/api/admin/modules/${m.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_published: !m.is_published }),
      });
      if (!res.ok) throw new Error('publish failed');
      setModules((prev) => prev.map((x) => (x.id === m.id ? { ...x, is_published: !m.is_published } : x)));
      showToast(t('toast.module.updated'), 'success');
    } catch {
      showToast(t('toast.error.generic'), 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const handlePublishAll = async () => {
    if (publishTarget === null) return;
    setPublishing(true);
    try {
      const res = await fetch('/api/admin/modules/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ module_type: activeType, is_published: publishTarget }),
      });
      if (!res.ok) throw new Error('publish failed');
      setModules((prev) => prev.map((m) => (m.module_type === activeType ? { ...m, is_published: publishTarget } : m)));
      showToast(t('toast.module.updated'), 'success');
    } catch {
      showToast(t('toast.error.generic'), 'error');
    } finally {
      setPublishing(false);
      setPublishTarget(null);
    }
  };

  const handleCreateThumbnails = async () => {
    const missing = modules.filter((m) => m.module_type === activeType && !m.thumbnail_url);
    let failed = 0;
    for (const [index, m] of missing.entries()) {
      setThumbsLeft(missing.length - index);
      try {
        const res = await fetch(`/api/admin/modules/${m.id}/thumbnail/auto`, { method: 'POST' });
        if (!res.ok) throw new Error('thumbnail failed');
        const { module: updated } = await res.json();
        setModules((prev) => prev.map((x) => (x.id === m.id ? { ...x, ...updated } : x)));
      } catch {
        failed++;
      }
    }
    setThumbsLeft(null);
    showToast(failed ? t('thumbs.failed', { count: failed }) : t('thumbs.done'), failed ? 'error' : 'success');
  };

  const handleRowThumbnailInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const moduleId = rowThumbnailModuleIdRef.current;
    e.target.value = '';
    rowThumbnailModuleIdRef.current = null;
    if (!file || !moduleId) return;

    if (!IMAGE_TYPES.includes(file.type)) {
      showToast(t('videos.thumbnail.error.format'), 'error');
      return;
    }
    if (file.size > THUMBNAIL_MAX_BYTES) {
      showToast(t('videos.thumbnail.error.size'), 'error');
      return;
    }

    setThumbnailUploadingId(moduleId);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const tr = await fetch(`/api/admin/modules/${moduleId}/thumbnail`, { method: 'POST', body: fd });
      if (!tr.ok) throw new Error('thumbnail failed');
      const td = await tr.json();
      const updated = td.module as Module;
      setModules((prev) => prev.map((m) => (m.id === moduleId ? { ...m, ...updated } : m)));
      showToast(t('toast.thumbnail.updated'), 'success');
    } catch {
      showToast(t('toast.error.generic'), 'error');
    } finally {
      setThumbnailUploadingId(null);
    }
  };

  const openRowThumbnailPicker = (moduleId: string) => {
    rowThumbnailModuleIdRef.current = moduleId;
    rowThumbnailInputRef.current?.click();
  };

  const openEditModule = (m: Module) => {
    setEditModule(m);
    setEditTitle(m.title);
    setEditOrder(String(m.order_index));
    setEditModuleType(m.module_type || 'full-body');
    setEditErrors({});
  };

  const closeEditModule = () => {
    setEditModule(null);
    setEditTitle('');
    setEditOrder('');
    setEditErrors({});
    setSavingEdit(false);
  };

  const handleSaveEditModule = async () => {
    if (!editModule) return;

    const errors: { title?: string; order?: string; moduleType?: string } = {};
    if (!editTitle.trim()) errors.title = t('modal.error.required');
    const orderTrimmed = editOrder.trim();
    if (!orderTrimmed || !/^-?\d+$/.test(orderTrimmed)) errors.order = t('modal.error.required');
    if (!editModuleType) errors.moduleType = t('modal.error.required');

    if (Object.keys(errors).length > 0) {
      setEditErrors(errors);
      return;
    }

    const orderNum = parseInt(orderTrimmed, 10);

    setSavingEdit(true);
    setEditErrors({});

    try {
      const res = await fetch(`/api/admin/modules/${editModule.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: editTitle.trim(),
          order_index: orderNum,
          module_type: editModuleType,
        }),
      });

      if (res.status === 409) {
        setEditErrors({ order: t('videos.form.order.duplicate') });
        return;
      }

      if (!res.ok) throw new Error('update failed');

      const data = await res.json();
      const updated = data.module as Module;
      setModules((prev) =>
        [...prev.filter((m) => m.id !== updated.id), updated].sort((a, b) => a.order_index - b.order_index)
      );
      closeEditModule();
      showToast(t('toast.module.updated'), 'success');
    } catch {
      showToast(t('toast.error.generic'), 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);

    try {
      const res = await fetch(`/api/admin/modules/${deleteTarget.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed');

      setModules((prev) => prev.filter(m => m.id !== deleteTarget.id));
      showToast(t('toast.module.deleted'), 'success');
    } catch {
      showToast(t('toast.error.generic'), 'error');
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const visibleModules = modules.filter((m) => m.module_type === activeType);
  const draftCount = visibleModules.filter((m) => !m.is_published).length;
  const missingThumbs = visibleModules.filter((m) => !m.thumbnail_url).length;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 text-silver-blue animate-spin" />
      </div>
    );
  }

  return (
    <div className="animate-fade-in space-y-8">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <div className="w-10 h-10 bg-silver-blue/10 rounded-xl flex items-center justify-center">
          <Video className="w-5 h-5 text-silver-blue" />
        </div>
        <h1 className="text-2xl font-bold text-cherry-brown" style={{ fontFamily: 'Poppins, sans-serif' }}>
          {t('videos.title')}
        </h1>
      </div>

      <input
        ref={rowThumbnailInputRef}
        type="file"
        accept={IMAGE_TYPES.join(',')}
        className="hidden"
        onChange={handleRowThumbnailInputChange}
      />

      {/* Specialisations */}
      <div className="flex flex-wrap gap-2">
        {MODULE_TYPES.map((type) => (
          <button
            key={type}
            type="button"
            // Switching would discard the upload list, which belongs to one specialisation.
            disabled={uploaderBusy && type !== activeType}
            title={uploaderBusy && type !== activeType ? t('bulk.locked') : undefined}
            onClick={() => setActiveType(type)}
            className={`px-4 py-2 rounded-full text-sm font-semibold border transition-colors disabled:opacity-40 ${
              type === activeType
                ? 'bg-silver-blue text-white border-silver-blue'
                : 'bg-white text-cherry-brown border-input-border hover:bg-snow-white'
            }`}
          >
            {t(`type.${type}`)} ({modules.filter((m) => m.module_type === type).length})
          </button>
        ))}
      </div>

      <BulkUploader
        key={activeType}
        moduleType={activeType}
        modules={visibleModules}
        onUploaded={handleUploaded}
        onBusyChange={setUploaderBusy}
      />

      {visibleModules.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-fg">
            {t('videos.publish.summary', { published: visibleModules.length - draftCount, draft: draftCount })}
          </p>
          <div className="flex flex-wrap gap-3">
          {missingThumbs > 0 && (
            <button
              type="button"
              disabled={thumbsLeft !== null || uploaderBusy}
              onClick={handleCreateThumbnails}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-full text-silver-blue bg-silver-blue/10 hover:bg-silver-blue/20 transition-colors disabled:opacity-50"
            >
              {thumbsLeft !== null ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageIcon className="w-4 h-4" />}
              {thumbsLeft !== null ? t('thumbs.running', { count: thumbsLeft }) : t('thumbs.create', { count: missingThumbs })}
            </button>
          )}
          <button
            type="button"
            onClick={() => setPublishTarget(draftCount > 0)}
            className="px-4 py-2 text-sm font-semibold rounded-full border border-input-border text-cherry-brown hover:bg-snow-white transition-colors"
          >
            {t(draftCount > 0 ? 'videos.publish.all' : 'videos.unpublish.all')}
          </button>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-3xl border border-card-border shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-beige-skin bg-snow-white/50">
                <th className="px-4 py-4 text-left text-xs font-semibold text-muted-fg uppercase tracking-wider w-16 min-w-[80px]" style={{ fontFamily: 'Poppins, sans-serif' }}>
                  {t('videos.col.order')}
                </th>
                <th className="px-4 py-4 text-left text-xs font-semibold text-muted-fg uppercase tracking-wider w-28 min-w-[140px]" style={{ fontFamily: 'Poppins, sans-serif' }}>
                  {t('videos.col.thumbnail')}
                </th>
                <th className="px-4 py-4 text-left text-xs font-semibold text-muted-fg uppercase tracking-wider min-w-[200px]" style={{ fontFamily: 'Poppins, sans-serif' }}>
                  {t('videos.col.title')}
                </th>
                <th className="px-4 py-4 text-left text-xs font-semibold text-muted-fg uppercase tracking-wider w-28 min-w-[110px]" style={{ fontFamily: 'Poppins, sans-serif' }}>
                  {t('videos.col.status')}
                </th>
                <th className="px-4 py-4 text-left text-xs font-semibold text-muted-fg uppercase tracking-wider w-20 min-w-[80px]" style={{ fontFamily: 'Poppins, sans-serif' }}>
                  {t('videos.col.duration')}
                </th>
                <th className="px-4 py-4 text-right text-xs font-semibold text-muted-fg uppercase tracking-wider w-40 min-w-[180px]" style={{ fontFamily: 'Poppins, sans-serif' }}>
                  {t('videos.col.actions')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-beige-skin/50">
              {visibleModules.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-muted-fg text-sm">
                    {t('videos.empty')}
                  </td>
                </tr>
              ) : (
                visibleModules.map((module, index) => (
                  <tr
                    key={module.id}
                    className="hover:bg-snow-white/50 transition-colors"
                    style={{
                      animationDelay: `${index * 50}ms`,
                      animationName: 'fadeIn',
                      animationDuration: '0.3s',
                      animationTimingFunction: 'ease-out',
                      animationFillMode: 'forwards'
                    }}
                  >
                    <td className="px-4 py-4 text-sm font-medium text-cherry-brown">
                      {module.order_index}
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-3">
                        {module.thumbnail_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={module.thumbnail_url}
                            alt=""
                            className="h-12 w-20 object-cover rounded-md border border-input-border bg-snow-white shadow-sm"
                          />
                        ) : (
                          <div className="h-12 w-20 rounded-md border border-dashed border-input-border bg-snow-white flex items-center justify-center">
                            <ImageIcon className="w-5 h-5 text-muted-fg/50" />
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={thumbnailUploadingId === module.id}
                          onClick={() => openRowThumbnailPicker(module.id)}
                          className="px-2 py-1 text-[10px] font-bold uppercase tracking-tight text-silver-blue bg-silver-blue/5 rounded hover:bg-silver-blue/10 transition-colors disabled:opacity-50 whitespace-nowrap"
                          style={{ fontFamily: 'Poppins, sans-serif' }}
                        >
                          {thumbnailUploadingId === module.id ? (
                            <Loader2 className="w-3 h-3 animate-spin inline" />
                          ) : module.thumbnail_url ? (
                            t('videos.thumbnail.replace')
                          ) : (
                            t('videos.thumbnail.upload')
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-4 text-sm font-medium text-cherry-brown">
                      <div className="flex items-center gap-2">
                        <PlayCircle className="w-4 h-4 text-silver-blue shrink-0" />
                        {module.title}
                      </div>
                    </td>
                    <td className="px-4 py-4 text-sm">
                      <span className={`px-3 py-1 rounded-full text-xs font-semibold ${
                        module.is_published
                          ? 'bg-status-active-bg text-status-active'
                          : 'bg-status-pending-bg text-status-pending'
                      }`}>
                        {t(module.is_published ? 'videos.status.published' : 'videos.status.draft')}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-sm text-muted-fg">
                      {formatDuration(module.duration_seconds)}
                    </td>
                    <td className="px-4 py-4 text-right">
                      <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                        <button
                          type="button"
                          disabled={togglingId === module.id}
                          onClick={() => handleTogglePublished(module)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-cherry-brown bg-snow-white rounded-full hover:bg-beige-skin/40 transition-colors disabled:opacity-50"
                        >
                          {module.is_published ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          {t(module.is_published ? 'videos.action.unpublish' : 'videos.action.publish')}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModule(module)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-silver-blue bg-silver-blue/10 rounded-full hover:bg-silver-blue/15 transition-colors"
                          style={{ fontFamily: 'Poppins, sans-serif' }}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          {t('videos.action.edit')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(module)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-destructive bg-destructive-bg rounded-full hover:bg-red-100 transition-colors"
                          style={{ fontFamily: 'Poppins, sans-serif' }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {t('videos.action.delete')}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        isOpen={!!editModule}
        onClose={closeEditModule}
        title={t('videos.edit.title')}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-cherry-brown mb-1.5" style={{ fontFamily: 'Raleway, sans-serif' }}>
              {t('videos.form.title')}
            </label>
            <input
              type="text"
              value={editTitle}
              onChange={(e) => {
                setEditTitle(e.target.value);
                setEditErrors((p) => ({ ...p, title: undefined }));
              }}
              className={`w-full px-4 py-2.5 rounded-xl border text-sm transition-colors ${editErrors.title ? 'border-destructive' : 'border-input-border'}`}
              style={{ fontFamily: 'Raleway, sans-serif' }}
            />
            {editErrors.title && <p className="mt-1 text-xs text-destructive">{editErrors.title}</p>}
          </div>
          <div>
            <label className="block text-sm font-medium text-cherry-brown mb-1.5" style={{ fontFamily: 'Raleway, sans-serif' }}>
              {t('videos.form.order')}
            </label>
            <input
              type="number"
              value={editOrder}
              onChange={(e) => {
                setEditOrder(e.target.value);
                setEditErrors((p) => ({ ...p, order: undefined }));
              }}
              className={`w-full px-4 py-2.5 rounded-xl border text-sm transition-colors ${editErrors.order ? 'border-destructive' : 'border-input-border'}`}
              style={{ fontFamily: 'Raleway, sans-serif' }}
            />
            {editErrors.order && <p className="mt-1 text-xs text-destructive">{editErrors.order}</p>}
          </div>
          <div>
            <label className="block text-sm font-medium text-cherry-brown mb-1.5" style={{ fontFamily: 'Raleway, sans-serif' }}>
              {t('videos.form.type')} <span className="text-destructive">*</span>
            </label>
            <select
              value={editModuleType}
              onChange={(e) => { setEditModuleType(e.target.value as ModuleType); setEditErrors((p) => ({ ...p, moduleType: undefined })); }}
              className={`w-full px-4 py-2.5 rounded-xl border text-sm transition-colors ${editErrors.moduleType ? 'border-destructive' : 'border-input-border'}`}
              style={{ fontFamily: 'Raleway, sans-serif' }}
            >
              {MODULE_TYPES.map((type) => (
                <option key={type} value={type}>{t(`type.${type}`)}</option>
              ))}
            </select>
            {editErrors.moduleType && <p className="mt-1 text-xs text-destructive">{editErrors.moduleType}</p>}
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={closeEditModule}
              disabled={savingEdit}
              className="px-4 py-2 text-sm font-semibold rounded-full border border-input-border text-cherry-brown hover:bg-snow-white transition-colors disabled:opacity-50"
              style={{ fontFamily: 'Poppins, sans-serif' }}
            >
              {t('modal.cancel')}
            </button>
            <button
              type="button"
              onClick={handleSaveEditModule}
              disabled={savingEdit}
              className="inline-flex items-center gap-2 px-4 py-2 bg-silver-blue text-white rounded-full text-sm font-semibold hover:bg-silver-blue-hover transition-colors disabled:opacity-50"
              style={{ fontFamily: 'Poppins, sans-serif' }}
            >
              {savingEdit && <Loader2 className="w-4 h-4 animate-spin" />}
              {t('videos.edit.save')}
            </button>
          </div>
        </div>
      </Modal>

      <AlertDialog
        isOpen={publishTarget !== null}
        onClose={() => setPublishTarget(null)}
        onConfirm={handlePublishAll}
        title={`${t(publishTarget ? 'videos.publish.all' : 'videos.unpublish.all')} — ${t(`type.${activeType}`)}`}
        description={t(publishTarget ? 'videos.publish.desc' : 'videos.unpublish.desc')}
        confirmText={t(publishTarget ? 'videos.action.publish' : 'videos.action.unpublish')}
        cancelText={t('modal.cancel')}
        isDestructive={publishTarget === false}
        isLoading={publishing}
      />

      <AlertDialog
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title={t('videos.confirm.delete')}
        description={t('videos.confirm.delete.desc')}
        confirmText={t('videos.action.delete')}
        cancelText={t('modal.cancel')}
        isDestructive
        isLoading={deleting}
      />
    </div>
  );
}
