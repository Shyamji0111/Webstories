const SMART_LINK = 'https://asiafilm.org/4/3d8336fe1055fc4481423ac91728d06a';

export function AdBanner() {
  return (
    <aside aria-label="Advertisement" className="w-full flex justify-center">
      <a
        href={SMART_LINK}
        target="_blank"
        rel="sponsored noopener noreferrer"
        className="flex min-h-[50px] w-full max-w-[320px] items-center justify-center rounded-lg border border-stone-300 bg-stone-100 px-4 text-sm font-semibold text-stone-700 hover:bg-stone-200"
      >
        Sponsored link
      </a>
    </aside>
  );
}
