import { ArrowLeft, Globe, Play } from 'lucide-react';
import type { DemoPost } from '../data/samplePosts';
import { formatIndianDate, getRelatedPosts, type SiteLang } from '../utils/news';

interface ArticleViewProps {
  post: DemoPost;
  lang: SiteLang;
  allPosts: DemoPost[];
  onToggleLang: () => void;
  onBack: () => void;
  onOpenStory: (post: DemoPost) => void;
  onOpenArticle: (post: DemoPost) => void;
}

export function ArticleView({
  post,
  lang,
  allPosts,
  onToggleLang,
  onBack,
  onOpenStory,
  onOpenArticle,
}: ArticleViewProps) {
  const article = post[lang];
  const related = getRelatedPosts(allPosts, post.id, post.category, 2);

  return (
    <div className="max-w-3xl mx-auto">
      <div className="flex items-center justify-between gap-4 mb-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-stone-900"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>{lang === 'hi' ? 'सभी ख़बरें' : 'All Stories'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleLang}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-stone-300 bg-white text-xs font-semibold text-stone-800 hover:border-red-700 hover:text-red-700 transition-colors"
        >
          <Globe className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{lang === 'hi' ? 'हिंदी / English' : 'English / हिंदी'}</span>
        </button>
      </div>

      <article>
        <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 mb-3">
          <span className="font-semibold text-red-700">{post.category}</span>
          <span aria-hidden="true">&middot;</span>
          <span>{post.readTime}</span>
          <span aria-hidden="true">&middot;</span>
          <time dateTime={post.createdAt}>{formatIndianDate(post.createdAt)}</time>
        </div>

        <h1 className="font-serif text-3xl sm:text-4xl font-bold text-stone-900 leading-tight tracking-tight text-balance">
          {article.title}
        </h1>

        <p className="mt-4 text-base sm:text-lg text-stone-600 leading-relaxed">
          {article.excerpt}
        </p>

        <figure className="mt-6 rounded-xl overflow-hidden bg-stone-200 border border-stone-200 aspect-video">
          <img
            src={post.images[0]}
            alt={article.title}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </figure>

        {/* AdSense-ready placement slot */}
        <aside
          aria-label="Advertisement"
          className="mt-6 rounded-lg border border-dashed border-stone-300 bg-stone-100 min-h-[84px] flex items-center justify-center"
        >
          <span className="text-[11px] tracking-[0.08em] uppercase text-stone-500">
            Advertisement
          </span>
        </aside>

        <div className="mt-6 rounded-xl bg-stone-900 text-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-base font-semibold">
              {lang === 'hi'
                ? 'तेज़ विज़ुअल रीकैप देखना चाहते हैं?'
                : 'Prefer a quick visual recap?'}
            </p>
            <p className="text-sm text-stone-300 mt-0.5">
              {lang === 'hi'
                ? '8-स्लाइड Google Web Story में मुख्य बातें स्वाइप करें।'
                : 'Swipe through all 8 highlights in Google Web Story format.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenStory(post)}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-red-700 hover:bg-red-600 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-4 h-4 fill-current" aria-hidden="true" />
            <span>
              {lang === 'hi' ? '8-स्लाइड वेब स्टोरी देखें' : 'View 8-Slide Web Story'}
            </span>
          </button>
        </div>

        <div className="mt-8 bg-white border border-stone-200 rounded-xl p-6 sm:p-9 space-y-6 text-[17px] leading-[1.82] text-stone-800">
          {article.sections.map((section, idx) => (
            <section key={idx} className="space-y-3">
              <h2 className="font-serif text-2xl font-bold text-stone-900">
                {section.heading}
              </h2>
              {section.paragraphs.map((p, pIdx) => (
                <p key={pIdx}>{p}</p>
              ))}
            </section>
          ))}

          <section className="space-y-3">
            <h2 className="font-serif text-2xl font-bold text-stone-900">
              {lang === 'hi' ? 'मुख्य बातें' : 'Key Takeaways'}
            </h2>
            <ul className="list-disc pl-6 space-y-1.5 text-stone-700">
              {article.bullets.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </section>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-stone-100">
                  {article.table.headers.map((header) => (
                    <th
                      key={header}
                      className="border border-stone-200 px-3.5 py-2.5 text-left font-bold text-stone-900"
                    >
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {article.table.rows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className="border border-stone-200 px-3.5 py-2.5 text-stone-700"
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <section className="space-y-3 pt-2">
            <h2 className="font-serif text-2xl font-bold text-stone-900">
              {lang === 'hi' ? 'अक्सर पूछे जाने वाले सवाल (FAQs)' : 'Frequently Asked Questions'}
            </h2>
            {article.faqs.map((faq, fIdx) => (
              <details
                key={fIdx}
                className="rounded-lg border border-stone-200 bg-stone-50 px-4 py-3"
              >
                <summary className="font-semibold text-stone-900 cursor-pointer text-base">
                  {faq.question}
                </summary>
                <p className="mt-2 text-sm text-stone-600 leading-relaxed">
                  {faq.answer}
                </p>
              </details>
            ))}
          </section>
        </div>
      </article>

      {related.length > 0 && (
        <section className="mt-12 pt-8 border-t border-stone-200" aria-label="Related stories">
          <h2 className="font-serif text-2xl font-bold text-stone-900 mb-5">
            {lang === 'hi' ? 'संबंधित ख़बरें' : 'Related Stories'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {related.map((item) => (
              <article
                key={item.id}
                className="bg-white border border-stone-200 rounded-xl overflow-hidden flex flex-col transition-colors hover:border-stone-300"
              >
                <button
                  type="button"
                  onClick={() => onOpenArticle(item)}
                  className="aspect-video bg-stone-200 overflow-hidden text-left"
                >
                  <img
                    src={item.images[0]}
                    alt={item[lang].title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                  />
                </button>
                <div className="p-4 flex flex-col flex-1">
                  <p className="text-xs text-stone-500 mb-1.5">
                    <span className="font-semibold text-red-700">{item.category}</span>
                    <span aria-hidden="true"> &middot; </span>
                    <span>{formatIndianDate(item.createdAt)}</span>
                  </p>
                  <h3 className="font-bold text-stone-900 leading-snug text-base flex-1">
                    <button
                      type="button"
                      onClick={() => onOpenArticle(item)}
                      className="text-left hover:text-red-700 transition-colors"
                    >
                      {item[lang].title}
                    </button>
                  </h3>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
