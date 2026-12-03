'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { SPECIALISATIONS, TYPE_COLOR } from '@/lib/specialisations';
import { LanguageToggle } from '@/components/LanguageToggle';

export default function LoginPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/admin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      if (res.ok) {
        router.push('/admin');
        router.refresh();
      } else {
        const data = await res.json();
        setError(t('login.error'));
      }
    } catch {
      setError(t('toast.error.generic'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <header className="glass-nav">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 h-20 flex items-center justify-between">
          <BrandLogo className="h-5 sm:h-6" />
          <LanguageToggle />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4">
      <div className="relative w-full max-w-[960px] grid md:grid-cols-2 glass-card rounded-3xl overflow-hidden animate-scale-in">
        {/* The four specialisations, in their own colours */}
        <div aria-hidden="true" className="hidden md:grid grid-rows-4 min-h-[520px]">
          {SPECIALISATIONS.map((type) => (
            <div key={type} className="flex items-end p-6" style={{ backgroundColor: TYPE_COLOR[type] }}>
              <span className="font-heading text-xl font-semibold text-white" suppressHydrationWarning>{t(`type.${type}`)}</span>
            </div>
          ))}
        </div>
        <div className="relative flex flex-col justify-center overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute -top-36 -right-36 w-72 h-72 rounded-full pointer-events-none bg-[radial-gradient(circle,rgba(106,136,164,0.18),transparent_66%)]"
        />
        <div className="relative px-8 sm:px-10 pt-10">
          <p className="mb-3 text-xs font-semibold font-heading uppercase tracking-[0.14em] text-silver-blue">
            MET Academy
          </p>
          <h1 className="text-3xl sm:text-4xl" suppressHydrationWarning>
            {t('login.title')}
          </h1>
        </div>

        <form onSubmit={handleSubmit} className="relative px-8 sm:px-10 py-8 space-y-5">
          {error && (
            <div className="p-3 bg-destructive-bg text-destructive rounded-lg text-sm font-medium text-center border border-red-200">
              {error}
            </div>
          )}
          
          <div>
            <label className="block text-sm font-medium text-cherry-brown mb-2" style={{ fontFamily: 'Raleway, sans-serif' }}>
              {t('login.email')}
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border border-input-border focus:border-silver-blue focus:ring-2 focus:ring-silver-blue/20 outline-none transition-all"
            />
          </div>
          
          <div>
            <label className="block text-sm font-medium text-cherry-brown mb-2" style={{ fontFamily: 'Raleway, sans-serif' }}>
              {t('login.password')}
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border border-input-border focus:border-silver-blue focus:ring-2 focus:ring-silver-blue/20 outline-none transition-all"
            />
          </div>
          
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 px-4 bg-silver-blue text-white rounded-full font-bold shadow-lg shadow-silver-blue/20 hover:bg-silver-blue-hover transition-colors flex items-center justify-center disabled:opacity-70 mt-4"
            style={{ fontFamily: 'Poppins, sans-serif' }}
          >
            {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : t('login.submit')}
          </button>
        </form>
        </div>
      </div>
      </main>
    </div>
  );
}
