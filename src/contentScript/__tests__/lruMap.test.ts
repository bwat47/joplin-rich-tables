import { describe, expect, it } from 'vitest';

import { LruMap } from '../shared/lruMap';

const CAPACITY = 3;

function filledMap(): LruMap<string, number> {
    const map = new LruMap<string, number>(CAPACITY);
    map.set('a', 1);
    map.set('b', 2);
    map.set('c', 3);
    return map;
}

describe('LruMap', () => {
    it('returns stored values and undefined for missing keys', () => {
        const map = filledMap();

        expect(map.get('a')).toBe(1);
        expect(map.get('missing')).toBeUndefined();
    });

    it('evicts the least recently inserted key once full', () => {
        const map = filledMap();

        map.set('d', 4);

        expect(map.get('a')).toBeUndefined();
        expect(map.get('b')).toBe(2);
        expect(map.get('d')).toBe(4);
    });

    it('spares a key that was read recently', () => {
        const map = filledMap();

        map.get('a');
        map.set('d', 4);

        expect(map.get('a')).toBe(1);
        expect(map.get('b')).toBeUndefined();
    });

    it('does not evict when overwriting an existing key at capacity', () => {
        const map = filledMap();

        map.set('b', 20);

        expect(map.get('a')).toBe(1);
        expect(map.get('b')).toBe(20);
        expect(map.get('c')).toBe(3);
    });

    it('treats an overwritten key as most recently used', () => {
        const map = filledMap();

        map.set('a', 10);
        map.set('d', 4);

        expect(map.get('a')).toBe(10);
        expect(map.get('b')).toBeUndefined();
    });

    it('removes every entry on clear', () => {
        const map = filledMap();

        map.clear();

        expect(map.get('a')).toBeUndefined();
        expect(map.get('b')).toBeUndefined();
        expect(map.get('c')).toBeUndefined();
    });

    it('evicts the sole entry on insert when capacity is 1', () => {
        const map = new LruMap<string, number>(1);

        map.set('a', 1);
        map.set('b', 2);

        expect(map.get('a')).toBeUndefined();
        expect(map.get('b')).toBe(2);
    });

    it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('rejects invalid capacity %s', (maxEntries) => {
        expect(() => new LruMap(maxEntries)).toThrow(RangeError);
    });
});
