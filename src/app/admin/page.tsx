'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { UsersTab } from '@/components/UsersTab';
import { VideosTab } from '@/components/VideosTab';

export default function AdminDashboard() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<'users' | 'videos'>('users');

  return (
    <div className="space-y-6">
      <div className="inline-flex gap-1 p-1 rounded-full glass-card">
        {(['users', 'videos'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            aria-current={activeTab === tab ? 'page' : undefined}
            className={`px-6 py-2.5 text-sm rounded-full transition-colors ${
              activeTab === tab
                ? 'bg-silver-blue text-white shadow-md'
                : 'text-muted-fg hover:text-cherry-brown hover:bg-silver-blue/10'
            }`}
          >
            {t(`nav.${tab}`)}
          </button>
        ))}
      </div>

      <div className="glass-card rounded-3xl p-4 sm:p-8 min-h-[500px]">
        {activeTab === 'users' ? <UsersTab /> : <VideosTab />}
      </div>
    </div>
  );
}
