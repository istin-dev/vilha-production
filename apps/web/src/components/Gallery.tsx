import { Building2, ChevronLeft, ChevronRight, Expand, LockKeyhole, X } from 'lucide-react';
import { AccessImage } from './AccessImage';
import { useCallback, useEffect, useRef, useState } from 'react';

type Props = { images: string[]; title: string; locked?: boolean };

/** Property photo gallery: responsive mosaic plus a full-screen lightbox with keyboard and swipe support. */
export function Gallery({ images, title, locked = false }: Props) {
  const [index, setIndex] = useState<number | null>(null);

  if (!images.length) {
    return (
      <div className="grid aspect-[16/9] max-h-[460px] w-full place-items-center rounded-3xl border border-line bg-gradient-to-br from-[#eef1f7] to-[#e3f2f1] text-muted sm:aspect-[21/9]">
        <div className="flex flex-col items-center gap-3 px-6 text-center">
          {locked ? <LockKeyhole className="size-9" aria-hidden="true" /> : <Building2 className="size-9" aria-hidden="true" />}
          <p className="font-semibold">{locked ? 'Unlock this property to see all photos' : 'The owner has not added photos yet'}</p>
        </div>
      </div>
    );
  }

  const extra = images.length - 3;
  const layout = images.length >= 3 ? 'md:grid-cols-[2fr_1fr] md:grid-rows-2' : images.length === 2 ? 'md:grid-cols-2' : '';
  return (
    <>
      <div className={`grid gap-2 sm:gap-3 ${layout} md:h-[min(62vh,520px)]`}>
        <button type="button" onClick={() => setIndex(0)} className={`relative overflow-hidden rounded-3xl aspect-[4/3] md:aspect-auto ${images.length >= 3 ? 'md:row-span-2' : ''}`} aria-label={`Open photo 1 of ${images.length}`}>
          <AccessImage src={images[0]} alt={`${title} – photo 1`} className="size-full object-cover transition-transform duration-500 hover:scale-[1.02]" fetchPriority="high" />
          <span className="badge badge-glass absolute bottom-4 right-4 md:hidden"><Expand />{images.length} photos</span>
        </button>
        {images.slice(1, 3).map((url, i) => (
          <button key={url} type="button" onClick={() => setIndex(i + 1)} className="relative hidden min-h-0 overflow-hidden rounded-3xl md:block" aria-label={`Open photo ${i + 2} of ${images.length}`}>
            <AccessImage src={url} alt={`${title} – photo ${i + 2}`} loading="lazy" className="size-full object-cover transition-transform duration-500 hover:scale-[1.03]" />
            {i === 1 && extra > 0 && <span className="absolute inset-0 grid place-items-center bg-ink/55 text-lg font-bold text-white">+{extra} more</span>}
          </button>
        ))}
      </div>
      {index !== null && <Lightbox images={images} title={title} start={index} onClose={() => setIndex(null)} />}
    </>
  );
}

function Lightbox({ images, title, start, onClose }: { images: string[]; title: string; start: number; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [current, setCurrent] = useState(start);
  const touch = useRef<number | null>(null);
  const go = useCallback((delta: number) => setCurrent((value) => (value + delta + images.length) % images.length), [images.length]);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') go(1);
      if (event.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      dialog?.close();
    };
  }, [go]);

  return (
    <dialog
      ref={ref}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-[#0b0920] p-0 text-white backdrop:bg-black"
      aria-label={`${title} photos`}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between px-4 py-3">
          <p className="text-sm font-semibold">{current + 1} / {images.length}</p>
          <button type="button" className="icon-btn text-white hover:bg-white/10" aria-label="Close photos" onClick={onClose}><X /></button>
        </div>
        <div
          className="relative flex flex-1 items-center justify-center px-2 pb-4 sm:px-16"
          onTouchStart={(event) => { touch.current = event.touches[0]?.clientX ?? null; }}
          onTouchEnd={(event) => {
            const startX = touch.current;
            const endX = event.changedTouches[0]?.clientX;
            if (startX !== null && endX !== undefined && Math.abs(endX - startX) > 40) go(endX < startX ? 1 : -1);
            touch.current = null;
          }}
        >
          <AccessImage src={images[current]} alt={`${title} – photo ${current + 1}`} className="max-h-full max-w-full rounded-xl object-contain" />
          {images.length > 1 && (
            <>
              <button type="button" className="absolute left-3 top-1/2 hidden size-12 -translate-y-1/2 place-items-center rounded-full bg-white/10 hover:bg-white/20 sm:grid" aria-label="Previous photo" onClick={() => go(-1)}><ChevronLeft /></button>
              <button type="button" className="absolute right-3 top-1/2 hidden size-12 -translate-y-1/2 place-items-center rounded-full bg-white/10 hover:bg-white/20 sm:grid" aria-label="Next photo" onClick={() => go(1)}><ChevronRight /></button>
            </>
          )}
        </div>
        {images.length > 1 && (
          <div className="scrollbar-none flex gap-2 overflow-x-auto px-4 pb-4">
            {images.map((url, i) => (
              <button key={url} type="button" onClick={() => setCurrent(i)} aria-label={`Show photo ${i + 1}`} aria-current={i === current} className={`h-14 w-20 shrink-0 overflow-hidden rounded-lg border-2 ${i === current ? 'border-white' : 'border-transparent opacity-60'}`}>
                <AccessImage src={url} alt="" className="size-full object-cover" loading="lazy" />
              </button>
            ))}
          </div>
        )}
      </div>
    </dialog>
  );
}
