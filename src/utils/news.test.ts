import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceSlideIndex,
  buildWsrvProxyUrl,
  filterPostsByCategory,
  formatIndianDate,
  getRelatedPosts,
  toggleSiteLanguage,
} from './news';
import type { DemoPost } from '../data/samplePosts';

const mkLocalized = (label: string) => ({
  title: label,
  excerpt: `${label} excerpt`,
  sections: [],
  bullets: [],
  table: { headers: [], rows: [] },
  faqs: [],
  slides: [],
});

const fixtures: DemoPost[] = [
  {
    id: 1,
    slug: 'cricket-one',
    category: 'Cricket',
    createdAt: '2026-12-26T08:30:00Z',
    readTime: '4 min read',
    images: ['/a.jpg'],
    hi: mkLocalized('क्रिकेट'),
    en: mkLocalized('Cricket'),
  },
  {
    id: 2,
    slug: 'auto-one',
    category: 'Automobile',
    createdAt: '2026-12-26T07:30:00Z',
    readTime: '5 min read',
    images: ['/b.jpg'],
    hi: mkLocalized('ऑटो'),
    en: mkLocalized('Auto'),
  },
  {
    id: 3,
    slug: 'cricket-two',
    category: 'Cricket',
    createdAt: '2026-12-26T06:30:00Z',
    readTime: '4 min read',
    images: ['/c.jpg'],
    hi: mkLocalized('क्रिकेट 2'),
    en: mkLocalized('Cricket 2'),
  },
];

test('filterPostsByCategory filters cleanly and returns all for All', () => {
  assert.equal(filterPostsByCategory(fixtures, 'All').length, 3);
  assert.equal(filterPostsByCategory(fixtures, 'Cricket').length, 2);
  assert.equal(filterPostsByCategory(fixtures, 'Automobile').length, 1);
  assert.equal(filterPostsByCategory(fixtures, 'Tech').length, 0);
});

test('getRelatedPosts prioritizes same category and excludes current post', () => {
  const related = getRelatedPosts(fixtures, 1, 'Cricket', 2);
  assert.equal(related.length, 2);
  assert.equal(related[0].id, 3);
  assert.equal(related[1].id, 2);
});

test('toggleSiteLanguage switches hi and en cleanly', () => {
  assert.equal(toggleSiteLanguage('hi'), 'en');
  assert.equal(toggleSiteLanguage('en'), 'hi');
});

test('advanceSlideIndex clamps slide navigation within bounds', () => {
  assert.equal(advanceSlideIndex(0, -1, 8), 0);
  assert.equal(advanceSlideIndex(0, 1, 8), 1);
  assert.equal(advanceSlideIndex(7, 1, 8), 7);
});

test('formatIndianDate formats valid ISO dates and leaves invalid strings unchanged', () => {
  assert.ok(formatIndianDate('2026-12-26T08:30:00Z').includes('2026'));
  assert.equal(formatIndianDate('not-a-date'), 'not-a-date');
});

test('buildWsrvProxyUrl validates URL scheme before encoding', () => {
  assert.ok(buildWsrvProxyUrl('https://upload.wikimedia.org/x.jpg', 1200, 675).includes('w=1200&h=675'));
  assert.ok(buildWsrvProxyUrl('https://upload.wikimedia.org/x.jpg', 720, 1280).includes('w=720&h=1280'));
  assert.equal(buildWsrvProxyUrl('javascript:alert(1)', 720, 1280), '');
});
