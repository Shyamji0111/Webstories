import { useEffect, useRef } from 'react';

declare global {
  interface Window {
    atOptions?: {
      key: string;
      format: string;
      height: number;
      width: number;
      params: Record<string, never>;
    };
  }
}

export function AdBanner() {
  const adSlotRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const adSlot = adSlotRef.current;
    if (!adSlot) return;

    window.atOptions = {
      key: 'd9bf1d40050746ee138da2aeb9a38890',
      format: 'iframe',
      height: 50,
      width: 320,
      params: {},
    };

    const script = document.createElement('script');
    // Keep this attribute before the type attribute, as Adsterra recommends for Cloudflare.
    script.setAttribute('data-cfasync', 'false');
    script.setAttribute('type', 'text/javascript');
    script.async = true;
    script.src = 'https://bauval.org/22/d9bf1d40050746ee138da2aeb9a38890';
    adSlot.appendChild(script);

    return () => {
      script.remove();
      adSlot.replaceChildren();
    };
  }, []);

  return (
    <aside
      aria-label="Advertisement"
      className="w-full min-h-[146px] rounded-xl border border-dashed border-stone-300 bg-stone-100 flex items-center justify-center overflow-hidden"
    >
      <div
        ref={adSlotRef}
        className="flex min-h-[50px] w-full items-center justify-center overflow-hidden"
      />
    </aside>
  );
}
