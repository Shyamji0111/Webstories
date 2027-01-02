import type { DemoPost } from '../data/samplePosts';

export type NewsCategory = 'All' | 'Cricket' | 'India' | 'World' | 'Politics' | 'Business' | 'Technology' | 'Entertainment' | 'Sports' | 'Science' | 'Education' | 'Other';
export type SiteLang = 'hi' | 'en';

export function filterPostsByCategory(
  posts: DemoPost[],
  category: NewsCategory
): DemoPost[] {
  if (category === 'All') return posts;
  return posts.filter((post) => post.category === category);
}

export function getRelatedPosts(
  posts: DemoPost[],
  currentPostId: number,
  currentCategory?: DemoPost['category'],
  limit = 2
): DemoPost[] {
  const candidates = posts.filter((post) => post.id !== currentPostId);
  if (currentCategory) {
    candidates.sort((a, b) => {
      const aMatch = a.category === currentCategory ? 0 : 1;
      const bMatch = b.category === currentCategory ? 0 : 1;
      return aMatch - bMatch;
    });
  }
  return candidates.slice(0, limit);
}

export function toggleSiteLanguage(current: SiteLang): SiteLang {
  return current === 'hi' ? 'en' : 'hi';
}

export function formatIndianDate(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function advanceSlideIndex(current: number, delta: number, total = 8): number {
  const next = current + delta;
  if (next < 0) return 0;
  if (next >= total) return total - 1;
  return next;
}

export function buildWsrvProxyUrl(rawUrl: string, width: number, height: number): string {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return `https://wsrv.nl/?url=${encodeURIComponent(parsed.toString())}&w=${width}&h=${height}&fit=cover&a=attention&output=webp`;
  } catch {
    return '';
  }
}
