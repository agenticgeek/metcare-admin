'use client';

import { useTranslation } from 'react-i18next';
import { LANGUAGES } from '@/i18n';

export function LanguageToggle() {
  const { i18n } = useTranslation();

  return (
    <div role="group" aria-label="Language" className="flex p-1 rounded-full border border-card-border bg-white/80">
      {LANGUAGES.map((lang) => (
        <button
          key={lang}
          lang={lang}
          type="button"
          aria-pressed={i18n.language === lang}
          onClick={() => i18n.changeLanguage(lang)}
          className={`px-3 py-1.5 rounded-full text-xs uppercase tracking-wider transition-colors ${
            i18n.language === lang ? 'bg-snow-white text-cherry-brown' : 'text-muted-fg hover:text-cherry-brown'
          }`}
        >
          {lang}
        </button>
      ))}
    </div>
  );
}
