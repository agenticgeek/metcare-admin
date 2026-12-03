'use client';

import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { UserPlus, RotateCcw, ShieldOff, Search, Loader2, TrashIcon, UserCheck, KeyRound } from 'lucide-react';
import { Modal, AlertDialog } from './Modal';
import { useToast } from './Toast';
import { formatDate } from '@/lib/utils';
import { ACCESS_TYPES, TYPE_COLOR, type AccessType } from '@/lib/specialisations';
import { AccessPicker } from './AccessPicker';

interface User {
  id: string;
  full_name: string;
  email: string;
  status: 'pending' | 'active' | 'disabled';
  created_at: string;
  access: AccessType[];
}

/** Lets "emilie" find "Émilie". */
function searchable(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  return ((words[0]?.[0] ?? '') + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase();
}

export function UsersTab() {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [disableTarget, setDisableTarget] = useState<User | null>(null);
  const [activateTarget, setActivateTarget] = useState<User | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [deleteConfirmUser, setDeleteConfirmUser] = useState<User | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [disabling, setDisabling] = useState(false);
  const [activating, setActivating] = useState(false);

  // List filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<User['status'] | 'all'>('all');
  const [accessFilter, setAccessFilter] = useState<AccessType | 'none' | 'all'>('all');

  // Form state
  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formErrors, setFormErrors] = useState<{ full_name?: string; email?: string; access?: string }>({});
  const [formAccess, setFormAccess] = useState<AccessType[]>([]);
  const [accessTarget, setAccessTarget] = useState<User | null>(null);
  const [editAccess, setEditAccess] = useState<AccessType[]>([]);
  const [savingAccess, setSavingAccess] = useState(false);
  const [creating, setCreating] = useState(false);

  const fetchUsers = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/users');
      if (res.ok) {
        const data = await res.json();
        setUsers(data.users || []);
      } else {
        showToast(t('users.error.load'), 'error');
      }
    } catch (err) {
      console.error('Failed to fetch users:', err);
    } finally {
      setLoading(false);
    }
    // Load once; a language switch must not refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const handleCreate = async () => {
    const errors: { full_name?: string; email?: string; access?: string } = {};

    if (!formName.trim()) {
      errors.full_name = t('modal.error.required');
    } else if (formName.trim().length < 2) {
      errors.full_name = t('modal.error.name.min');
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!formEmail.trim()) {
      errors.email = t('modal.error.required');
    } else if (!emailRegex.test(formEmail.trim())) {
      errors.email = t('modal.error.email.invalid');
    }

    if (formAccess.length === 0) errors.access = t('access.error.required');

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setCreating(true);
    setFormErrors({});

    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ full_name: formName.trim(), email: formEmail.trim(), access: formAccess }),
      });

      if (res.status === 409) {
        setFormErrors({ email: t('modal.error.duplicate') });
        setCreating(false);
        return;
      }

      if (!res.ok) {
        showToast(t('toast.error.generic'), 'error');
        setCreating(false);
        return;
      }

      const data = await res.json();
      
      // Update state in an order that avoids hydration/unmount issues
      setCreating(false); 
      setUsers((prev) => [data.user, ...prev]);
      setIsCreateModalOpen(false);
      setFormName('');
      setFormEmail('');
      showToast(t('toast.user.created'), 'success');
      return; // Exit early to avoid the finally block setting creating to false again
    } catch {
      showToast(t('toast.error.generic'), 'error');
      setCreating(false);
    }
  };

  const handleSaveAccess = async () => {
    if (!accessTarget) return;
    setSavingAccess(true);
    try {
      const res = await fetch(`/api/admin/users/${accessTarget.id}/access`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ access: editAccess }),
      });
      if (!res.ok) throw new Error('access update failed');
      const { access } = await res.json();
      setUsers((prev) => prev.map((u) => (u.id === accessTarget.id ? { ...u, access } : u)));
      setAccessTarget(null);
      showToast(t('toast.access.updated'), 'success');
    } catch {
      showToast(t('toast.error.generic'), 'error');
    } finally {
      setSavingAccess(false);
    }
  };

  const handleResend = async (userId: string) => {
    setResendingId(userId);
    try {
      const res = await fetch(`/api/admin/users/${userId}/resend`, { method: 'POST' });
      if (res.ok) {
        showToast(t('toast.email.resent'), 'success');
      } else {
        showToast(t('toast.error.generic'), 'error');
      }
    } catch {
      showToast(t('toast.error.generic'), 'error');
    } finally {
      setResendingId(null);
    }
  };

  const handleDisable = async () => {
    if (!disableTarget) return;
    setDisabling(true);
    try {
      const res = await fetch(`/api/admin/users/${disableTarget.id}/disable`, {
        method: 'PATCH',
      });
      if (res.ok) {
        setUsers((prev) =>
          prev.map((u) => (u.id === disableTarget.id ? { ...u, status: 'disabled' as const } : u))
        );
        showToast(t('toast.user.disabled'), 'success');
      } else {
        showToast(t('toast.error.generic'), 'error');
      }
    } catch {
      showToast(t('toast.error.generic'), 'error');
    } finally {
      setDisabling(false);
      setDisableTarget(null);
    }
  };

  const handleActivate = async () => {
    if (!activateTarget) return;
    setActivating(true);
    try {
      const res = await fetch(`/api/admin/users/${activateTarget.id}/activate`, {
        method: 'PATCH',
      });
      if (res.ok) {
        setUsers((prev) =>
          prev.map((u) => (u.id === activateTarget.id ? { ...u, status: 'active' as const } : u))
        );
        showToast(t('toast.user.activated'), 'success');
      } else {
        showToast(t('toast.error.generic'), 'error');
      }
    } catch {
      showToast(t('toast.error.generic'), 'error');
    } finally {
      setActivating(false);
      setActivateTarget(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteConfirmUser) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/admin/users/${deleteConfirmUser.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Failed to delete');
      
      setUsers(users.filter(u => u.id !== deleteConfirmUser.id));
      showToast(t('toast.user.deleted'), 'success');
      setDeleteConfirmUser(null);
    } catch (err: any) {
      showToast(t('toast.error.generic'), 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const getStatusBadge = (status: string) => {
    const config = {
      active: { label: t('users.status.active'), bg: 'bg-status-active-bg', text: 'text-status-active', dot: 'bg-status-active' },
      pending: { label: t('users.status.pending'), bg: 'bg-status-pending-bg', text: 'text-status-pending', dot: 'bg-status-pending' },
      disabled: { label: t('users.status.disabled'), bg: 'bg-status-disabled-bg', text: 'text-status-disabled', dot: 'bg-status-disabled' },
    };
    const s = config[status as keyof typeof config] || config.disabled;
    return (
      <span className={`inline-flex items-center gap-1.5 px-3 py-1 whitespace-nowrap rounded-full text-xs font-semibold ${s.bg} ${s.text}`}>
        <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
        {s.label}
      </span>
    );
  };

  const query = searchable(search.trim());
  const visibleUsers = users.filter(
    (u) =>
      (statusFilter === 'all' || u.status === statusFilter) &&
      (accessFilter === 'all' || (accessFilter === 'none' ? u.access.length === 0 : u.access.includes(accessFilter))) &&
      (!query || searchable(u.full_name).includes(query) || searchable(u.email).includes(query))
  );
  const stats = [
    { key: 'all' as const, label: t('users.stat.all'), value: users.length, color: 'var(--cherry-brown)' },
    ...(['active', 'pending', 'disabled'] as const).map((key) => ({
      key,
      label: t(`users.stat.${key}`),
      value: users.filter((u) => u.status === key).length,
      color: `var(--status-${key})`,
    })),
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 text-silver-blue animate-spin" />
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <h1 className="text-3xl sm:text-4xl">{t('users.title')}</h1>
        <button
          id="btn-create-user"
          onClick={() => {
            setFormName('');
            setFormEmail('');
            setFormAccess([]);
            setFormErrors({});
            setIsCreateModalOpen(true);
          }}
          className="flex items-center gap-2 px-4 py-2.5 bg-silver-blue text-white rounded-full text-sm font-semibold hover:bg-silver-blue-hover transition-all duration-200 shadow-md hover:shadow-lg"
          style={{ fontFamily: 'Poppins, sans-serif' }}
        >
          <UserPlus className="w-4 h-4" />
          {t('users.create')}
        </button>
      </div>

      {/* Overview: each figure also filters the list */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        {stats.map((stat) => (
          <button
            key={stat.key}
            type="button"
            aria-pressed={statusFilter === stat.key}
            onClick={() => setStatusFilter(stat.key)}
            className={`text-left px-5 py-4 rounded-3xl border bg-white transition-all hover:-translate-y-0.5 hover:shadow-md ${
              statusFilter === stat.key ? 'border-silver-blue shadow-md' : 'border-card-border'
            }`}
          >
            <span className="block text-3xl font-bold" style={{ color: stat.color }}>{stat.value}</span>
            <span className="block mt-1 text-sm text-muted-fg">{stat.label}</span>
          </button>
        ))}
      </div>

      {/* Search and access filter */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <label className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-fg" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('users.search')}
            aria-label={t('users.search')}
            className="w-full pl-11 pr-4 py-3 rounded-full border border-input-border bg-white text-sm"
          />
        </label>
        <select
          value={accessFilter}
          onChange={(e) => setAccessFilter(e.target.value as AccessType | 'none' | 'all')}
          aria-label={t('users.col.access')}
          className="max-w-full px-4 py-3 rounded-full border border-input-border bg-white text-sm text-cherry-brown"
        >
          <option value="all">{t('users.filter.allAccess')}</option>
          {ACCESS_TYPES.map((type) => (
            <option key={type} value={type}>{t(`type.${type}`)}</option>
          ))}
          <option value="none">{t('access.none')}</option>
        </select>
      </div>

      {/* List */}
      <ul id="users-table" className="bg-white rounded-3xl border border-card-border divide-y divide-card-border overflow-hidden">
        {visibleUsers.length === 0 && (
          <li className="px-6 py-14 text-center text-sm text-muted-fg">{t('users.empty')}</li>
        )}
        {visibleUsers.map((user) => {
          const color = user.access[0] ? TYPE_COLOR[user.access[0]] : '#9c9590';
          return (
            <li
              key={user.id}
              className="flex flex-col lg:flex-row lg:items-center gap-3 lg:gap-5 px-4 sm:px-6 py-4 hover:bg-snow-white/50 transition-colors"
            >
              <div className="flex items-center gap-4 min-w-0 lg:w-[28%]">
                <span
                  aria-hidden="true"
                  className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center text-sm font-semibold font-heading"
                  style={{ color, backgroundColor: `${color}1f` }}
                >
                  {initials(user.full_name)}
                </span>
                <div className="min-w-0">
                  <p className="font-semibold text-cherry-brown truncate">{user.full_name}</p>
                  <p className="text-sm text-muted-fg truncate">{user.email}</p>
                </div>
              </div>
              <div className="flex items-center gap-3 lg:w-[190px] shrink-0">
                {getStatusBadge(user.status)}
                <span className="text-xs text-muted-fg">{formatDate(user.created_at)}</span>
              </div>
              <div className="flex flex-wrap gap-1.5 flex-1">
                {user.access.length === 0 && (
                  <span className="text-xs font-semibold text-destructive">{t('access.none')}</span>
                )}
                {user.access.map((type) => (
                  <span
                    key={type}
                    className="px-2.5 py-1 rounded-full text-xs font-semibold"
                    style={{ color: TYPE_COLOR[type], backgroundColor: `${TYPE_COLOR[type]}1a` }}
                  >
                    {t(`type.${type}`)}
                  </span>
                ))}
              </div>
                      <div className="flex flex-wrap items-center lg:justify-end gap-2">
                        <button
                          onClick={() => {
                            setEditAccess(user.access);
                            setAccessTarget(user);
                          }}
                          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-silver-blue bg-silver-blue/10 rounded-full hover:bg-silver-blue/20 transition-colors"
                          style={{ fontFamily: 'Poppins, sans-serif' }}
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          {t('users.action.access')}
                        </button>
                        {user.status === 'pending' && (
                          <button
                            id={`btn-resend-${user.id}`}
                            onClick={() => handleResend(user.id)}
                            disabled={resendingId === user.id}
                            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-silver-blue bg-silver-blue/10 rounded-full hover:bg-silver-blue/20 transition-colors disabled:opacity-50"
                            style={{ fontFamily: 'Poppins, sans-serif' }}
                          >
                            {resendingId === user.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <RotateCcw className="w-3.5 h-3.5" />
                            )}
                            {t('users.action.resend')}
                          </button>
                        )}
                        {user.status === 'active' && (
                          <button
                            id={`btn-disable-${user.id}`}
                            onClick={() => setDisableTarget(user)}
                            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-destructive bg-destructive-bg rounded-full hover:bg-red-100 transition-colors"
                            style={{ fontFamily: 'Poppins, sans-serif' }}
                          >
                            <ShieldOff className="w-3.5 h-3.5" />
                            {t('users.action.disable')}
                          </button>
                        )}
                        {user.status === 'disabled' && (
                          <button
                            id={`btn-activate-${user.id}`}
                            onClick={() => setActivateTarget(user)}
                            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-status-active bg-status-active-bg rounded-full hover:bg-green-100 transition-colors"
                            style={{ fontFamily: 'Poppins, sans-serif' }}
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            {t('users.action.activate')}
                          </button>
                        )}
                        <button
                          onClick={() => setDeleteConfirmUser(user)}
                          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-destructive border border-destructive/30 rounded-full hover:bg-destructive-bg transition-colors"
                          style={{ fontFamily: 'Poppins, sans-serif' }}
                        >
                          <TrashIcon className="w-3.5 h-3.5" />
                          {t('users.action.delete')}
                        </button>
                      </div>
            </li>
          );
        })}
      </ul>

      {/* Create User Modal */}
      <Modal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        title={t('modal.create.title')}
      >
        <div className="space-y-4">
          {/* Full Name */}
          <div>
            <label
              htmlFor="input-fullname"
              className="block text-sm font-medium text-cherry-brown mb-1.5"
              style={{ fontFamily: 'Raleway, sans-serif' }}
            >
              {t('modal.field.fullname')}
            </label>
            <input
              id="input-fullname"
              type="text"
              value={formName}
              onChange={(e) => { setFormName(e.target.value); setFormErrors((p) => ({ ...p, full_name: undefined })); }}
              className={`w-full px-4 py-2.5 rounded-xl border text-sm transition-colors ${
                formErrors.full_name ? 'border-destructive' : 'border-input-border'
              }`}
              style={{ fontFamily: 'Raleway, sans-serif' }}
              placeholder="Marie Dupont"
            />
            {formErrors.full_name && (
              <p className="mt-1 text-xs text-destructive">{formErrors.full_name}</p>
            )}
          </div>

          {/* Email */}
          <div>
            <label
              htmlFor="input-email"
              className="block text-sm font-medium text-cherry-brown mb-1.5"
              style={{ fontFamily: 'Raleway, sans-serif' }}
            >
              {t('modal.field.email')}
            </label>
            <input
              id="input-email"
              type="email"
              value={formEmail}
              onChange={(e) => { setFormEmail(e.target.value); setFormErrors((p) => ({ ...p, email: undefined })); }}
              className={`w-full px-4 py-2.5 rounded-xl border text-sm transition-colors ${
                formErrors.email ? 'border-destructive' : 'border-input-border'
              }`}
              style={{ fontFamily: 'Raleway, sans-serif' }}
              placeholder="marie@example.com"
            />
            {formErrors.email && (
              <p className="mt-1 text-xs text-destructive">{formErrors.email}</p>
            )}
          </div>

          {/* Access */}
          <div>
            <AccessPicker
              value={formAccess}
              onChange={(value) => { setFormAccess(value); setFormErrors((p) => ({ ...p, access: undefined })); }}
            />
            {formErrors.access && <p className="mt-1 text-xs text-destructive">{formErrors.access}</p>}
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              onClick={() => setIsCreateModalOpen(false)}
              className="px-4 py-2 text-sm font-semibold rounded-full border border-input-border text-cherry-brown hover:bg-snow-white transition-colors"
              style={{ fontFamily: 'Poppins, sans-serif' }}
            >
              {t('modal.cancel')}
            </button>
            <button
              id="btn-submit-create"
              onClick={handleCreate}
              disabled={creating}
              className="flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-full bg-silver-blue text-white hover:bg-silver-blue-hover transition-colors disabled:opacity-50"
              style={{ fontFamily: 'Poppins, sans-serif' }}
            >
              <span className="flex items-center gap-2">
                {creating && <Loader2 className="w-4 h-4 animate-spin" />}
                {t('modal.submit')}
              </span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Edit Access Modal */}
      <Modal
        isOpen={!!accessTarget}
        onClose={() => setAccessTarget(null)}
        title={`${t('users.col.access')} — ${accessTarget?.full_name ?? ''}`}
      >
        <div className="space-y-4">
          <AccessPicker value={editAccess} onChange={setEditAccess} />
          {editAccess.length === 0 && <p className="text-xs text-destructive">{t('access.warning.none')}</p>}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              onClick={() => setAccessTarget(null)}
              className="px-4 py-2 text-sm font-semibold rounded-full border border-input-border text-cherry-brown hover:bg-snow-white transition-colors"
            >
              {t('modal.cancel')}
            </button>
            <button
              onClick={handleSaveAccess}
              disabled={savingAccess}
              className="flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-full bg-silver-blue text-white hover:bg-silver-blue-hover transition-colors disabled:opacity-50"
            >
              {savingAccess && <Loader2 className="w-4 h-4 animate-spin" />}
              {t('videos.edit.save')}
            </button>
          </div>
        </div>
      </Modal>

      {/* Disable Confirmation Dialog */}
      <AlertDialog
        isOpen={!!disableTarget}
        onClose={() => setDisableTarget(null)}
        onConfirm={handleDisable}
        title={t('users.confirm.disable')}
        description={t('users.confirm.disable.desc')}
        confirmText={t('users.action.disable')}
        cancelText={t('modal.cancel')}
        isDestructive
        isLoading={disabling}
      />

      {/* Activate Confirmation Dialog */}
      <AlertDialog
        isOpen={!!activateTarget}
        onClose={() => setActivateTarget(null)}
        onConfirm={handleActivate}
        title={t('users.confirm.activate')}
        description={t('users.confirm.activate.desc')}
        confirmText={t('users.action.activate')}
        cancelText={t('modal.cancel')}
        isLoading={activating}
      />

      {/* Delete Confirmation Dialog */}
      <AlertDialog
        isOpen={!!deleteConfirmUser}
        onClose={() => setDeleteConfirmUser(null)}
        onConfirm={handleDelete}
        title={t('users.confirm.delete')}
        description={t('users.confirm.delete.desc')}
        confirmText={t('users.action.delete')}
        cancelText={t('modal.cancel')}
        isDestructive
        isLoading={isDeleting}
      />
    </div>
  );
}
