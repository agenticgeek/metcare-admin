'use client';

import { useTranslation } from 'react-i18next';
import { useRouter, usePathname } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { LanguageToggle } from '@/components/LanguageToggle';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();

  // Don't show navbar on login page
  if (pathname === '/admin/login') {
    return <>{children}</>;
  }

  const handleLogout = async () => {
    try {
      await fetch('/api/admin/auth/logout', { method: 'POST' });
      router.push('/admin/login');
      router.refresh();
    } catch (err) {
      console.error('Logout failed:', err);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <header className="glass-nav z-10 sticky top-0">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 h-20 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <BrandLogo className="h-5 sm:h-6" />
            <div className="h-6 w-px bg-cherry-brown/15 hidden sm:block" />
            <div className="text-xs font-semibold font-heading uppercase tracking-[0.14em] text-silver-blue hidden sm:block" suppressHydrationWarning>
              {t('login.title')}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <LanguageToggle />
            <button
              onClick={handleLogout}
              aria-label={t('nav.logout')}
              className="flex items-center gap-2 px-4 py-2.5 rounded-full border border-cherry-brown text-sm text-cherry-brown transition-colors hover:border-silver-blue hover:bg-silver-blue/10"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline" suppressHydrationWarning>{t('nav.logout')}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto p-4 sm:p-6 lg:px-10 lg:py-8">
        {children}
      </main>
    </div>
  );
}
