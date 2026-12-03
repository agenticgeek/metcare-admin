'use client';

import { I18nextProvider } from 'react-i18next';
import { useEffect } from 'react';
import i18n, { LANGUAGES } from '@/i18n';
import { ToastProvider } from './Toast';

export function Providers({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const storedLang = localStorage.getItem('met_admin_lang');
    // Ignore anything that is not a language the portal has.
    if (storedLang && storedLang !== 'fr' && (LANGUAGES as readonly string[]).includes(storedLang)) {
      i18n.changeLanguage(storedLang);
    }
  }, []);

  return (
    <I18nextProvider i18n={i18n}>
      <ToastProvider>
        {children}
      </ToastProvider>
    </I18nextProvider>
  );
}
