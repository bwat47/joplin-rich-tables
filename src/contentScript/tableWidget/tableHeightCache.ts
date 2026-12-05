/**
 * Tiny LRU cache for last-measured table widget heights.
 *
 * Purpose: Provide better `WidgetType.estimatedHeight` values so CodeMirror
 * can stabilize scrolling when large block widgets are mounted/rebuilt.
 */

import { LruMap } from '../shared/lruMap';

/** Per-index capacity: each index holds up to this many tables. */
// fallow-ignore-next-line test-only-export -- tests fill the cache to capacity
export const MAX_ENTRIES = 200;

class TableHeightCache {
    // Two independent indexes over the same measurements. Sharing one budget would
    // halve the effective capacity, since every measurement writes to both, and would
    // let a table's two entries evict each other.
    private readonly byText = new LruMap<string, number>(MAX_ENTRIES);
    private readonly byPosition = new LruMap<number, number>(MAX_ENTRIES);

    public getMeasureKey(tableFrom: number, tableText: string): string {
        // Prefer a stable per-table key for requestMeasure deduping.
        return `from:${tableFrom}|text:${tableText}`;
    }

    public get(params: { tableFrom: number; tableText: string }): number | undefined {
        // During in-table edits, `tableText` changes but `tableFrom` usually doesn't.
        // During edits above the table, `tableFrom` changes but `tableText` doesn't.
        // Checking both makes the cache useful in both situations.
        //
        // Text wins: identical source at the same editor width renders to the same
        // height, so a text hit is this table's own measurement. A position hit only
        // means some table was last measured at that offset, which stops being this
        // table as soon as one above it is deleted.
        return this.byText.get(params.tableText) ?? this.byPosition.get(params.tableFrom);
    }

    public set(params: { tableFrom: number; tableText: string; heightPx: number }): void {
        const { tableFrom, tableText, heightPx } = params;
        if (!Number.isFinite(heightPx) || heightPx <= 0) {
            return;
        }

        this.byText.set(tableText, heightPx);
        this.byPosition.set(tableFrom, heightPx);
    }

    public clear(): void {
        this.byText.clear();
        this.byPosition.clear();
    }
}

export const tableHeightCache = new TableHeightCache();
