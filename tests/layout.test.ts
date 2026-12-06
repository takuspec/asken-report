import { describe, expect, it } from 'vitest';
import { defaultLayout, normalizeLayout } from '../src/layout/types';

const box = (l: ReturnType<typeof defaultLayout>, id: string) => l.landscape.find((b) => b.id === id)!;

describe('食事の並び', () => {
  it('上の段が朝食・昼食、下の段が夕食・間食', () => {
    const l = defaultLayout();
    expect(box(l, 'meal:lunch').y).toBe(box(l, 'meal:breakfast').y);
    expect(box(l, 'meal:dinner').x).toBe(box(l, 'meal:breakfast').x);
    expect(box(l, 'meal:dinner').y).toBeGreaterThan(box(l, 'meal:breakfast').y);
  });
  it('以前に保存した配置は昼食と夕食の場所を入れ替え、2回目は入れ替えない', () => {
    const old = { version: 1, landscape: [{ id: 'meal:lunch', x: 0, y: 50, w: 30, h: 40, visible: true }, { id: 'meal:dinner', x: 40, y: 10, w: 20, h: 30, visible: true }], portrait: [] };
    const once = normalizeLayout(old);
    expect(box(once, 'meal:lunch')).toMatchObject({ x: 40, y: 10, w: 20, h: 30 });
    expect(box(once, 'meal:dinner')).toMatchObject({ x: 0, y: 50, w: 30, h: 40 });
    expect(box(normalizeLayout(JSON.parse(JSON.stringify(once))), 'meal:lunch')).toMatchObject({ x: 40, y: 10 });
  });
});
