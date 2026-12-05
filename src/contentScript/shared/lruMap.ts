/**
 * Bounded map with least-recently-used eviction.
 *
 * Insertion order is recency order: `get` and `set` both move a key to the end,
 * so the oldest key is always the first one `keys()` yields.
 */
export class LruMap<K, V> {
    private readonly entries = new Map<K, V>();

    constructor(private readonly maxEntries: number) {
        if (!Number.isInteger(maxEntries) || maxEntries < 1) {
            throw new RangeError(`LruMap maxEntries must be a positive integer, got ${maxEntries}`);
        }
    }

    public get(key: K): V | undefined {
        if (!this.entries.has(key)) {
            return undefined;
        }
        const value = this.entries.get(key) as V;
        // Refresh recency.
        this.entries.delete(key);
        this.entries.set(key, value);
        return value;
    }

    public set(key: K, value: V): void {
        // A key already present is being refreshed, not added, so it needs no eviction.
        if (!this.entries.delete(key) && this.entries.size >= this.maxEntries) {
            const oldest = this.entries.keys().next();
            if (!oldest.done) {
                this.entries.delete(oldest.value);
            }
        }
        this.entries.set(key, value);
    }

    public clear(): void {
        this.entries.clear();
    }
}
