import { describe, expect, it } from 'vitest';
import manifestJson from '../../public/book/manifest.json';
import { resolveAssetUrl, type BookManifest } from './types';

describe('resolveAssetUrl', () => {
  it('joins relative base URLs cleanly', () => {
    expect(resolveAssetUrl('./book', 'manifest.json')).toBe('./book/manifest.json');
    expect(resolveAssetUrl('./book/', '/pages/cover_front.webp')).toBe('./book/pages/cover_front.webp');
  });

  it('joins absolute or nested embed paths cleanly', () => {
    expect(resolveAssetUrl('/exhibits/bianjing/book/', 'calligraphy/cover_front.png')).toBe(
      '/exhibits/bianjing/book/calligraphy/cover_front.png',
    );
  });
});

describe('public/book/manifest.json', () => {
  it('declares book title, cover, and all 4 spreads with exact poems', () => {
    const manifest = manifestJson as BookManifest;

    expect(manifest.title).toBe('汴京遗梦');
    expect(manifest.cover.id).toBe('cover_front');
    expect(manifest.cover.poem).toBe('汴京遗梦');
    expect(manifest.spreads).toHaveLength(4);
    expect(manifest.spreads.map((s) => s.poem)).toEqual([
      '沾衣欲湿杏花雨，吹面不寒杨柳风',
      '烟柳画桥，风帘翠幕，参差十万人家',
      '且将新火试新茶，诗酒趁年华',
      '斜阳古道柳依依，晚市归人踏月迟',
    ]);
  });
});
