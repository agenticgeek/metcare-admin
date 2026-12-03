'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { LanguageToggle } from '@/components/LanguageToggle';

export default function LoginPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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
        setError(t('login.error'));
      }
    } catch {
      setError(t('toast.error.generic'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-[1.1fr_1fr]">
      {/* Brand photo: a banner on phones, a full-height panel on larger screens */}
      <div className="relative h-64 sm:h-80 lg:h-auto overflow-hidden bg-cherry-brown">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/login.webp" alt="" className="absolute inset-0 h-full w-full object-cover object-[50%_12%]" />
        <div className="absolute inset-0 bg-gradient-to-t from-cherry-brown via-cherry-brown/25 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-6 sm:p-10 lg:p-14">
          <p className="font-heading font-bold text-white text-3xl sm:text-4xl lg:text-6xl leading-[1.05] tracking-tight">MET Academy</p>
          <p className="mt-3 max-w-md text-sm sm:text-base lg:text-lg font-medium text-white/90" suppressHydrationWarning>
            {t('login.tagline')}
          </p>
        </div>
      </div>

      <main className="flex flex-col px-6 sm:px-12 py-6 lg:py-10">
        <div className="flex items-center justify-between">
          <BrandLogo className="h-5 sm:h-6" />
          <LanguageToggle />
        </div>

        <div className="flex-1 flex items-center justify-center py-10">
          <div className="w-full max-w-[420px]">
            <h1 className="text-4xl sm:text-5xl leading-[1.05]" suppressHydrationWarning>{t('login.welcome')}</h1>
            <p className="mt-3 mb-9 text-muted-fg" suppressHydrationWarning>{t('login.lead')}</p>

            <form onSubmit={handleSubmit} className="space-y-5">
              {error && (
                <p role="alert" className="px-4 py-3 bg-destructive-bg text-destructive rounded-2xl text-sm font-medium">
                  {error}
                </p>
              )}

              <label className="block">
                <span className="block mb-2 text-sm font-semibold text-cherry-brown" suppressHydrationWarning>{t('login.email')}</span>
                <span className="relative block">
                  <Mail className="absolute left-5 top-1/2 -translate-y-1/2 w-4 h-4 text-silver-blue" />
                  <input
                    type="email"
                    required
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full h-14 pl-12 pr-5 rounded-2xl border border-input-border bg-white outline-none transition-all"
                  />
                </span>
              </label>

              <div>
                <label htmlFor="login-password" className="block mb-2 text-sm font-semibold text-cherry-brown" suppressHydrationWarning>
                  {t('login.password')}
                </label>
                <span className="relative block">
                  <Lock className="absolute left-5 top-1/2 -translate-y-1/2 w-4 h-4 text-silver-blue" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full h-14 pl-12 pr-14 rounded-2xl border border-input-border bg-white outline-none transition-all"
                  />
                  <button
                    type="button"
                    aria-label={t('login.showPassword')}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full text-muted-fg hover:text-cherry-brown"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </span>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-14 mt-3 rounded-full bg-cherry-brown text-white text-base font-semibold shadow-xl shadow-cherry-brown/20 transition-all hover:bg-cherry-brown-light hover:-translate-y-0.5 flex items-center justify-center disabled:opacity-70"
              >
                {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <span suppressHydrationWarning>{t('login.submit')}</span>}
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
