import { useMemo, useState } from 'react';
import { Globe, Play } from 'lucide-react';
import { DEMO_POSTS, type DemoPost } from './data/samplePosts';
import {
  filterPostsByCategory,
  formatIndianDate,
  toggleSiteLanguage,
  type NewsCategory,
  type SiteLang,
} from './utils/news';
import { ArticleView } from './components/ArticleView';
import { WebStoryModal } from './components/WebStoryModal';
import { LegalPage, type LegalPageKey } from './components/LegalPage';

type ActiveRoute =
  | { view: 'home' }
  | { view: 'article'; postId: number }
  | { view: 'legal'; page: LegalPageKey };

const CATEGORIES: NewsCategory[] = ['All', 'Cricket', 'India', 'World', 'Politics', 'Business', 'Technology', 'Entertainment', 'Sports', 'Science', 'Education', 'Other'];

const CATEGORY_LABELS_HI: Record<NewsCategory, string> = {
  All: 'सभी',
  Cricket: 'क्रिकेट', India: 'भारत', World: 'दुनिया', Politics: 'राजनीति', Business: 'बिज़नेस', Technology: 'टेक्नोलॉजी', Entertainment: 'मनोरंजन', Sports: 'खेल', Science: 'विज्ञान', Education: 'शिक्षा', Other: 'अन्य',
};

const CATEGORY_LABELS_EN: Record<NewsCategory, string> = {
  All: 'All',
  Cricket: 'Cricket', India: 'India', World: 'World', Politics: 'Politics', Business: 'Business', Technology: 'Technology', Entertainment: 'Entertainment', Sports: 'Sports', Science: 'Science', Education: 'Education', Other: 'Other',
};

export default function App() {
  const [route, setRoute] = useState<ActiveRoute>({ view: 'home' });
  const [category, setCategory] = useState<NewsCategory>('All');
  const [lang, setLang] = useState<SiteLang>('hi');
  const [activeStory, setActiveStory] = useState<DemoPost | null>(null);

  const visiblePosts = useMemo(
    () => filterPostsByCategory(DEMO_POSTS, category),
    [category]
  );

  const leadPost = visiblePosts[0] || DEMO_POSTS[0];
  const secondaryPosts = visiblePosts.slice(1);

  const openHome = (nextCategory: NewsCategory = 'All') => {
    setCategory(nextCategory);
    setRoute({ view: 'home' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openArticle = (post: DemoPost) => {
    setRoute({ view: 'article', postId: post.id });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openLegal = (page: LegalPageKey) => {
    setRoute({ view: 'legal', page });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activeArticle =
    route.view === 'article'
      ? DEMO_POSTS.find((p) => p.id === route.postId) || DEMO_POSTS[0]
      : null;

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 flex flex-col">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-stone-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="h-14 md:h-16 flex items-center justify-between gap-3 md:gap-8">
            <a
              href="#home"
              onClick={(e) => {
                e.preventDefault();
                openHome('All');
              }}
              className="inline-flex flex-col items-start whitespace-nowrap shrink-0 leading-none"
            >
              <span className="font-serif text-xl font-bold tracking-tight text-stone-900 leading-none">
                Bharat <span className="text-red-700">Plus</span>
              </span>
              <span className="block text-[10px] font-sans font-semibold tracking-[0.14em] text-red-700 leading-tight mt-0.5">
                Webstorie
              </span>
            </a>

            <nav aria-label="News categories" className="hidden md:flex items-center gap-6">
              {CATEGORIES.map((cat) => {
                const isActive = route.view === 'home' && category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => openHome(cat)}
                    className={`py-5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'border-red-700 text-stone-900'
                        : 'border-transparent text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {lang === 'hi' ? CATEGORY_LABELS_HI[cat] : CATEGORY_LABELS_EN[cat]}
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setLang((prev) => toggleSiteLanguage(prev))}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg border border-stone-300 bg-white hover:border-red-700 hover:text-red-700 text-stone-800 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{lang === 'hi' ? 'हिंदी / EN' : 'EN / हिंदी'}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveStory(DEMO_POSTS[0])}
                className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                <span className="hidden sm:inline">Web Stories</span>
                <span className="sm:hidden">Stories</span>
              </button>
            </div>
          </div>

          <nav
            aria-label="Mobile news categories"
            className="flex md:hidden items-center gap-5 border-t border-stone-100 overflow-x-auto story-scroll-hide"
          >
            {CATEGORIES.map((cat) => {
              const isActive = route.view === 'home' && category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => openHome(cat)}
                  className={`py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'border-red-700 text-stone-900'
                      : 'border-transparent text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {lang === 'hi' ? CATEGORY_LABELS_HI[cat] : CATEGORY_LABELS_EN[cat]}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-7 sm:py-9">
        {route.view === 'home' && (
          <div className="space-y-10">
            <section aria-label="Featured story">
              <div className="flex items-end justify-between gap-4 mb-6 pb-4 border-b border-stone-200">
                <div>
                  <h1 className="font-serif text-3xl sm:text-4xl font-bold tracking-tight text-stone-900">
                    {category === 'All'
                      ? lang === 'hi'
                        ? 'ताज़ा ख़बरें'
                        : 'Latest News'
                      : `${lang === 'hi' ? CATEGORY_LABELS_HI[category] : CATEGORY_LABELS_EN[category]}`}
                  </h1>
                  <p className="mt-1 text-sm text-stone-600">
                    {lang === 'hi'
                      ? 'क्रिकेट की ताज़ा ख़बरें — हिंदी और अंग्रेज़ी में पढ़ें।'
                      : 'Latest news across categories — switch between Hindi and English anytime.'}
                  </p>
                </div>
              </div>

              {visiblePosts.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-xl p-12 text-center">
                  <p className="text-stone-600">No stories found in {lang === 'hi' ? CATEGORY_LABELS_HI[category] : CATEGORY_LABELS_EN[category]}.</p>
                  <button
                    type="button"
                    onClick={() => openHome('All')}
                    className="mt-3 text-sm font-semibold text-red-700 hover:underline"
                  >
                    View all stories
                  </button>
                </div>
              ) : (
                <article className="bg-white border border-stone-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
                  <button
                    type="button"
                    onClick={() => openArticle(leadPost)}
                    className="lg:col-span-7 aspect-video lg:aspect-auto bg-stone-200 overflow-hidden block text-left"
                  >
                    <img
                      src={leadPost.images[0]}
                      alt={leadPost[lang].title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                    />
                  </button>

                  <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-stone-500 mb-3">
                        <span className="font-semibold text-red-700">{lang === 'hi' ? CATEGORY_LABELS_HI[leadPost.category] : CATEGORY_LABELS_EN[leadPost.category]}</span>
                        <span aria-hidden="true">&middot;</span>
                        <span>{leadPost.readTime}</span>
                        <span aria-hidden="true">&middot;</span>
                        <time dateTime={leadPost.createdAt}>
                          {formatIndianDate(leadPost.createdAt)}
                        </time>
                      </div>
                      <h2 className="font-serif text-2xl sm:text-3xl font-bold text-stone-900 leading-tight text-balance">
                        <button
                          type="button"
                          onClick={() => openArticle(leadPost)}
                          className="text-left hover:text-red-700 transition-colors"
                        >
                          {leadPost[lang].title}
                        </button>
                      </h2>
                      <p className="mt-4 text-sm sm:text-base text-stone-600 leading-relaxed">
                        {leadPost[lang].excerpt}
                      </p>
                    </div>

                    <div className="mt-6 pt-5 border-t border-stone-200 flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => openArticle(leadPost)}
                        className="px-4 py-2 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold transition-colors"
                      >
                        {lang === 'hi' ? 'पूरा लेख पढ़ें' : 'Read Article'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveStory(leadPost)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 hover:text-red-800"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                        <span>{lang === 'hi' ? 'वेब स्टोरी देखें' : 'View Web Story'}</span>
                      </button>
                    </div>
                  </div>
                </article>
              )}
            </section>

            {secondaryPosts.length > 0 && (
              <section aria-label="More headlines">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {secondaryPosts.map((post) => (
                    <article
                      key={post.id}
                      className="bg-white border border-stone-200 rounded-xl overflow-hidden flex flex-col transition-colors hover:border-stone-300"
                    >
                      <button
                        type="button"
                        onClick={() => openArticle(post)}
                        className="aspect-video bg-stone-200 overflow-hidden block text-left"
                      >
                        <img
                          src={post.images[0]}
                          alt={post[lang].title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                        />
                      </button>
                      <div className="p-5 flex flex-col flex-1">
                        <div className="flex items-center gap-2 text-xs text-stone-500 mb-2">
                          <span className="font-semibold text-red-700">{lang === 'hi' ? CATEGORY_LABELS_HI[post.category] : CATEGORY_LABELS_EN[post.category]}</span>
                          <span aria-hidden="true">&middot;</span>
                          <span>{post.readTime}</span>
                          <span aria-hidden="true">&middot;</span>
                          <time dateTime={post.createdAt}>
                            {formatIndianDate(post.createdAt)}
                          </time>
                        </div>
                        <h3 className="text-lg font-bold text-stone-900 leading-snug mb-2">
                          <button
                            type="button"
                            onClick={() => openArticle(post)}
                            className="text-left hover:text-red-700 transition-colors"
                          >
                            {post[lang].title}
                          </button>
                        </h3>
                        <p className="text-sm text-stone-600 leading-relaxed flex-1">
                          {post[lang].excerpt}
                        </p>
                        <div className="mt-4 pt-3.5 border-t border-stone-100 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => openArticle(post)}
                            className="text-xs font-semibold text-stone-900 hover:underline"
                          >
                            {lang === 'hi' ? 'पूरा लेख पढ़ें' : 'Read Article'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveStory(post)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:text-red-800"
                          >
                            <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                            <span>{lang === 'hi' ? 'वेब स्टोरी' : 'Web Story'}</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}

            <section aria-label="Visual Web Stories" className="pt-2">
              <div className="flex items-end justify-between gap-4 mb-5">
                <div>
                  <h2 className="font-serif text-2xl font-bold text-stone-900">
                    {lang === 'hi' ? 'वेब स्टोरीज़' : 'Web Stories'}
                  </h2>
                  <p className="text-sm text-stone-600 mt-0.5">
                    {lang === 'hi'
                      ? '8 तेज़ विज़ुअल स्लाइड्स देखने के लिए किसी भी कार्ड पर टैप करें।'
                      : 'Tap any card to swipe through 8 quick visual slides.'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                {DEMO_POSTS.map((post) => (
                  <button
                    key={post.id}
                    type="button"
                    onClick={() => setActiveStory(post)}
                    className="group relative aspect-[9/14] rounded-xl overflow-hidden bg-stone-900 text-left border border-stone-200"
                  >
                    <img
                      src={post.images[1] || post.images[0]}
                      alt={post[lang].title}
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
                    <div className="absolute bottom-0 left-0 right-0 p-5 text-white">
                      <p className="text-[11px] font-semibold text-red-300 mb-1.5">
                        {lang === 'hi' ? CATEGORY_LABELS_HI[post.category] : CATEGORY_LABELS_EN[post.category]} &middot; 8 slides
                      </p>
                      <h3 className="font-serif text-lg font-bold leading-snug">
                        {post[lang].title}
                      </h3>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}

        {route.view === 'article' && activeArticle && (
          <ArticleView
            post={activeArticle}
            lang={lang}
            allPosts={DEMO_POSTS}
            onToggleLang={() => setLang((prev) => toggleSiteLanguage(prev))}
            onBack={() => openHome('All')}
            onOpenArticle={openArticle}
          />
        )}

        {route.view === 'legal' && (
          <LegalPage page={route.page} onBack={() => openHome('All')} />
        )}
      </main>

      <footer className="border-t border-stone-200 bg-white mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-7 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-stone-500">
          <span>&copy; 2026 Bharat Plus Webstorie. All rights reserved.</span>
          <nav aria-label="Legal and feeds" className="flex flex-wrap items-center justify-center gap-5">
            <button
              type="button"
              onClick={() => openLegal('about')}
              className="hover:text-stone-900 hover:underline"
            >
              About Us
            </button>
            <button
              type="button"
              onClick={() => openLegal('privacy')}
              className="hover:text-stone-900 hover:underline"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => openLegal('disclaimer')}
              className="hover:text-stone-900 hover:underline"
            >
              Disclaimer
            </button>
            <button
              type="button"
              onClick={() => openLegal('contact')}
              className="hover:text-stone-900 hover:underline"
            >
              Contact Us
            </button>
            <a href="/rss.xml" className="hover:text-stone-900 hover:underline">
              RSS
            </a>
            <a href="/sitemap.xml" className="hover:text-stone-900 hover:underline">
              Sitemap
            </a>
          </nav>
        </div>
      </footer>

      {activeStory && (
        <WebStoryModal
          post={activeStory}
          lang={lang}
          onClose={() => setActiveStory(null)}
          onReadArticle={openArticle}
        />
      )}
    </div>
  );
}
