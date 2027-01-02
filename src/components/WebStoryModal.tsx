import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Pause,
  Play,
  X,
} from 'lucide-react';
import type { DemoPost } from '../data/samplePosts';
import { advanceSlideIndex, type SiteLang } from '../utils/news';

interface WebStoryModalProps {
  post: DemoPost;
  lang: SiteLang;
  onClose: () => void;
  onReadArticle: (post: DemoPost) => void;
}

export function WebStoryModal({ post, lang, onClose, onReadArticle }: WebStoryModalProps) {
  const [slideIndex, setSlideIndex] = useState(0);
  const [autoPlaying, setAutoPlaying] = useState(true);

  const slides = post[lang].slides;
  const totalSlides = slides.length;
  const currentSlide = slides[slideIndex] || slides[0];
  const currentImage = post.images[slideIndex % post.images.length];

  useEffect(() => {
    setSlideIndex(0);
    setAutoPlaying(true);
  }, [post.id, lang]);

  useEffect(() => {
    if (!autoPlaying) return;
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => {
        if (prev >= totalSlides - 1) {
          setAutoPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 5500);
    return () => window.clearInterval(timer);
  }, [autoPlaying, totalSlides]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setSlideIndex((prev) => advanceSlideIndex(prev, 1, totalSlides));
      if (e.key === 'ArrowLeft') setSlideIndex((prev) => advanceSlideIndex(prev, -1, totalSlides));
      if (e.key === ' ') {
        e.preventDefault();
        setAutoPlaying((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose, totalSlides]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Web Story: ${post[lang].title}`}
      className="fixed inset-0 z-50 bg-stone-950/95 flex items-center justify-center p-4"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close Web Story"
        className="absolute top-4 right-4 p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
      >
        <X className="w-5 h-5" aria-hidden="true" />
      </button>

      <div className="flex items-center gap-4 w-full max-w-[520px] justify-center">
        <button
          type="button"
          onClick={() => setSlideIndex((prev) => advanceSlideIndex(prev, -1, totalSlides))}
          disabled={slideIndex === 0}
          aria-label="Previous slide"
          className="hidden sm:flex p-3 rounded-full bg-white/10 hover:bg-white/20 text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors shrink-0"
        >
          <ChevronLeft className="w-5 h-5" aria-hidden="true" />
        </button>

        <div className="relative w-full max-w-[360px] h-[min(86vh,680px)] aspect-[9/16] rounded-2xl overflow-hidden bg-stone-900 shadow-2xl border border-white/10">
          <img
            src={currentImage}
            alt={currentSlide.heading}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/30 to-black/50" />

          <button
            type="button"
            aria-label="Go to previous slide"
            onClick={() => setSlideIndex((prev) => advanceSlideIndex(prev, -1, totalSlides))}
            className="absolute inset-y-16 left-0 w-1/3 z-10 bg-transparent"
          />
          <button
            type="button"
            aria-label="Go to next slide"
            onClick={() => setSlideIndex((prev) => advanceSlideIndex(prev, 1, totalSlides))}
            className="absolute inset-y-16 right-0 w-2/3 z-10 bg-transparent"
          />

          <div className="absolute top-3 left-3 right-3 flex gap-1 z-20" aria-hidden="true">
            {slides.map((_, idx) => (
              <div key={idx} className="h-1 flex-1 rounded-full bg-white/30 overflow-hidden">
                <div
                  className={`h-full rounded-full bg-white transition-all duration-200 ${
                    idx <= slideIndex ? 'w-full' : 'w-0'
                  }`}
                />
              </div>
            ))}
          </div>

          <div className="absolute top-6 left-4 right-4 z-20 flex items-center justify-between text-white">
            <span className="text-xs font-semibold tracking-tight">
              Bharat Plus Webstorie &middot; {post.category === 'Cricket' ? 'Bharat Plus' : post.category}
            </span>
            <button
              type="button"
              onClick={() => setAutoPlaying((prev) => !prev)}
              aria-label={autoPlaying ? 'Pause story' : 'Play story'}
              className="p-1.5 rounded-full bg-black/40 hover:bg-black/65 text-white transition-colors"
            >
              {autoPlaying ? (
                <Pause className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Play className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>

          <div className="absolute bottom-0 left-0 right-0 z-20 p-6 text-white">
            <p className="text-[11px] font-semibold text-red-300 tabular-nums mb-1.5">
              Slide {slideIndex + 1} / {totalSlides}
            </p>
            <h2 className="font-serif text-2xl font-bold leading-snug mb-2">
              {currentSlide.heading}
            </h2>
            <p className="text-sm text-stone-100 leading-relaxed">
              {currentSlide.caption}
            </p>

            {slideIndex === totalSlides - 1 && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onReadArticle(post);
                }}
                className="mt-4 w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-lg bg-red-700 hover:bg-red-600 text-white text-sm font-semibold transition-colors"
              >
                <span>{lang === 'hi' ? 'पूरा लेख पढ़ें' : 'Read Full Article'}</span>
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setSlideIndex((prev) => advanceSlideIndex(prev, 1, totalSlides))}
          disabled={slideIndex === totalSlides - 1}
          aria-label="Next slide"
          className="hidden sm:flex p-3 rounded-full bg-white/10 hover:bg-white/20 text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors shrink-0"
        >
          <ChevronRight className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
