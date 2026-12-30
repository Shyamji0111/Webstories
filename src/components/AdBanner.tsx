import { useEffect, useRef } from 'react';

const AD_KEY = 'd9bf1d40050746ee138da2aeb9a38890';
const AD_SCRIPT_URL = 'https://bauval.org/22/d9bf1d40050746ee138da2aeb9a38890';

export function AdBanner() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const adWindow = window as typeof window & {
      atOptions?: {
        key: string;
        format: string;
        height: number;
        width: number;
        params: Record<string, never>;
      };
    };

    adWindow.atOptions = {
      key: AD_KEY,
      format: 'iframe',
      height: 50,
      width: 320,
      params: {},
    };

    const script = document.createElement('script');
    script.async = true;
    script.dataset.cfasync = 'false';
    script.src = AD_SCRIPT_URL;
    container.appendChild(script);

    return () => {
      script.remove();
      container.replaceChildren();
    };
  }, []);

  return (
    <aside
      aria-label="Advertisement"
      className="w-full min-h-[146px] rounded-xl border border-dashed border-stone-300 bg-stone-100 flex items-center justify-center overflow-hidden"
    >
      <div
        ref={containerRef}
        className="w-[320px] h-[50px] max-w-full flex items-center justify-center"
      />
    </aside>
  );
}
