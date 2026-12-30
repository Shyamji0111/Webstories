const AD_TAG_DOCUMENT = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>
      html, body {
        width: 320px;
        height: 50px;
        margin: 0;
        padding: 0;
        overflow: hidden;
        background: transparent;
      }
    </style>
    <script>
      atOptions = {
        'key' : 'd9bf1d40050746ee138da2aeb9a38890',
        'format' : 'iframe',
        'height' : 50,
        'width' : 320,
        'params' : {}
      };
    </script>
    <script data-cfasync="false" src="https://bauval.org/22/d9bf1d40050746ee138da2aeb9a38890"></script>
  </head>
  <body></body>
</html>`;

export function AdBanner() {
  return (
    <aside
      aria-label="Advertisement"
      className="w-full min-h-[146px] rounded-xl border border-dashed border-stone-300 bg-stone-100 flex items-center justify-center overflow-hidden"
    >
      <iframe
        title="Advertisement"
        srcDoc={AD_TAG_DOCUMENT}
        width="320"
        height="50"
        scrolling="no"
        className="block max-w-full border-0"
      />
    </aside>
  );
}
