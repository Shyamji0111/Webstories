import { ArrowLeft } from 'lucide-react';

export type LegalPageKey = 'about' | 'privacy' | 'disclaimer' | 'contact';

interface LegalPageProps {
  page: LegalPageKey;
  onBack: () => void;
}

export function LegalPage({ page, onBack }: LegalPageProps) {
  return (
    <div className="max-w-3xl mx-auto">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-stone-900 mb-6"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        <span>Back to Home</span>
      </button>

      <article className="bg-white border border-stone-200 rounded-xl p-6 sm:p-10 space-y-6 text-stone-800 leading-relaxed">
        {page === 'about' && (
          <>
            <header className="pb-5 border-b border-stone-200">
              <h1 className="font-serif text-3xl font-bold text-stone-900">
                About Us (हमारे बारे में)
              </h1>
              <p className="mt-2 text-stone-600">
                Fast, readable, and factual updates in Hindi and English.
              </p>
            </header>
            <p>
              Bharat Plus Webstorie एक स्वतंत्र डिजिटल न्यूज़ पोर्टल है जहाँ पाठकों को क्रिकेट (Cricket), ऑटोमोबाइल (Automobile), और टेक्नोलॉजी (Tech) से जुड़ी ताज़ा ख़बरें, तुलना तालिकाएँ और विज़ुअल Google Web Stories सरल भाषा में उपलब्ध कराई जाती हैं।
            </p>
            <ul className="list-disc pl-6 space-y-1.5 text-stone-700">
              <li><strong>Cricket Coverage:</strong> International fixtures, IPL updates, pitch analysis, and live match context.</li>
              <li><strong>Automobile News:</strong> Electric vehicle launches, highway reviews, pricing, and India mobility trends.</li>
              <li><strong>Tech Desk:</strong> Smartphones, software releases, and consumer electronics updates.</li>
            </ul>
          </>
        )}

        {page === 'privacy' && (
          <>
            <header className="pb-5 border-b border-stone-200">
              <h1 className="font-serif text-3xl font-bold text-stone-900">
                Privacy Policy (गोपनीयता नीति)
              </h1>
              <p className="mt-2 text-sm text-stone-500">Effective Date: 1 January 2026</p>
            </header>
            <p>
              Bharat Plus Webstorie में आपकी गोपनीयता (Privacy) हमारे लिए महत्वपूर्ण है। यह नीति बताती है कि जब आप हमारी वेबसाइट और Web Stories का उपयोग करते हैं, तो कौन सी जानकारी एकत्र और उपयोग की जा सकती है।
            </p>
            <section className="space-y-2">
              <h2 className="text-xl font-bold text-stone-900">1. Information We Collect</h2>
              <p>
                We do not require reader accounts or passwords. Standard edge logs (such as IP address, browser type, and timestamp) may be processed temporarily for security and CDN caching.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="text-xl font-bold text-stone-900">2. Cookies &amp; Google AdSense</h2>
              <p>
                Third-party vendors, including Google, may use cookies to serve ads based on a user&apos;s prior visits to this website or other websites. Users can opt out of personalized advertising through Google Ads Settings.
              </p>
            </section>
          </>
        )}

        {page === 'disclaimer' && (
          <>
            <header className="pb-5 border-b border-stone-200">
              <h1 className="font-serif text-3xl font-bold text-stone-900">
                Disclaimer (अस्वीकरण)
              </h1>
              <p className="mt-2 text-sm text-stone-500">Effective Date: 1 January 2026</p>
            </header>
            <p>
              Bharat Plus Webstorie पर प्रकाशित सभी समाचार, तुलनाएँ और Google Web Stories केवल सामान्य सूचना के लिए हैं। कीमतें, स्पेसिफिकेशन और मैच शेड्यूल प्रकाशन के बाद बदल सकते हैं।
            </p>
            <section className="space-y-2">
              <h2 className="text-xl font-bold text-stone-900">Advertising &amp; External Links</h2>
              <p>
                Programmatic ads served by Google AdSense or partners are clearly labeled and never influence editorial coverage. Please verify final details with official announcements before making purchasing decisions.
              </p>
            </section>
          </>
        )}

        {page === 'contact' && (
          <>
            <header className="pb-5 border-b border-stone-200">
              <h1 className="font-serif text-3xl font-bold text-stone-900">
                Contact Us (संपर्क करें)
              </h1>
              <p className="mt-2 text-stone-600">
                News tips, editorial corrections, copyright inquiries, and feedback.
              </p>
            </header>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div className="bg-stone-50 border border-stone-200 rounded-lg p-4">
                <h2 className="font-bold text-stone-900 text-sm mb-1">Editorial Desk</h2>
                <p className="text-xs text-stone-500 mb-2">News tips &amp; corrections</p>
                <a href="mailto:editor@webstorie.site" className="text-xs font-semibold text-red-700 hover:underline break-all">
                  editor@webstorie.site
                </a>
              </div>
              <div className="bg-stone-50 border border-stone-200 rounded-lg p-4">
                <h2 className="font-bold text-stone-900 text-sm mb-1">Privacy &amp; Copyright</h2>
                <p className="text-xs text-stone-500 mb-2">DMCA &amp; image credit</p>
                <a href="mailto:legal@webstorie.site" className="text-xs font-semibold text-red-700 hover:underline break-all">
                  legal@webstorie.site
                </a>
              </div>
              <div className="bg-stone-50 border border-stone-200 rounded-lg p-4">
                <h2 className="font-bold text-stone-900 text-sm mb-1">Partnerships</h2>
                <p className="text-xs text-stone-500 mb-2">Advertising &amp; syndication</p>
                <a href="mailto:contact@webstorie.site" className="text-xs font-semibold text-red-700 hover:underline break-all">
                  contact@webstorie.site
                </a>
              </div>
            </div>
          </>
        )}
      </article>
    </div>
  );
}
