/** Client logo symbol (V + house + location pin), cut from the supplied artwork with a transparent background. */
export function BrandMark({ height = 36 }: { height?: number }) {
  return <img src="/logo-mark.png" alt="" width={Math.round(height * 1.9)} height={height} className="shrink-0 select-none" draggable={false} />;
}

export function Brand({ inverse = false, tagline = false }: { inverse?: boolean; tagline?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <BrandMark />
      <span className="flex flex-col leading-none">
        <span className={`text-[21px] font-extrabold tracking-[0.12em] ${inverse ? 'text-white' : 'text-ink'}`}>VILHA</span>
        {tagline && <span className={`mt-1 text-[9.5px] font-bold tracking-[0.2em] ${inverse ? 'text-[#5fd6c8]' : 'text-brand-strong'}`}>RENT · BUY · SELL</span>}
      </span>
    </span>
  );
}
