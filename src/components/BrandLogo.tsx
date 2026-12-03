/** Official METCARE® wordmark (same file as the other METCARE tunnels). Never recolour or stretch it. */
export function BrandLogo({ className = 'h-6' }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/brand/logo-cherry.svg" alt="METCARE®" className={`w-auto ${className}`} />
  );
}
