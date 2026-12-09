// Logo y frase de Grupo Uno (pantallas de entrada, menú para clientes).
export const SLOGAN = 'Vos elegís, nosotros lo preparamos.';

export function Logo({ className = 'mx-auto w-56' }: { className?: string }) {
  return <img src="/grupo-uno-logo.webp" alt="Grupo Uno" className={className} width={600} height={369} />;
}

export function BrandHeader({ subtitle = 'Cantina Poli · 2026 - 2027' }: { subtitle?: string }) {
  return (
    <div className="text-center">
      <Logo />
      <p className="font-display mt-2 text-xl font-semibold">
        <span className="text-[#7fa22a]">Vos elegís,</span> <span className="text-brand">nosotros lo preparamos.</span>
      </p>
      {subtitle && <p className="mt-1 text-xs font-bold tracking-[.2em] text-ink uppercase">{subtitle}</p>}
    </div>
  );
}
