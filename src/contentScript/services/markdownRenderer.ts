import { Facet } from '@codemirror/state';

import type { RenderMarkupResult } from '../../contentScriptBridge/contentScriptMessages';
import { logger } from '../../logger';
import { LruMap } from '../shared/lruMap';
import { textFragmentPreservingBr } from './domFragment';
import { postProcessFragment } from './htmlPostProcessor';
import { sanitizeToFragment } from './htmlSanitizer';

/**
 * Markdown rendering service that communicates with the main plugin
 * to render markdown content using Joplin's renderMarkup command.
 */

export type RenderMarkupFn = (markdown: string, id: string) => Promise<RenderMarkupResult | null>;

/**
 * Interface for markdown rendering service.
 * Allows decoupling widgets/editors from the specific caching/rendering implementation.
 */
export interface MarkdownRenderService {
    /**
     * Both accessors hand back a fresh copy: the cached fragment is never inserted anywhere, so
     * appending one caller's result cannot empty another cell's content.
     */
    render(text: string): Promise<DocumentFragment>;
    getCached(text: string): DocumentFragment | undefined;
    clear(): void;
}

// Cache for rendered markdown to avoid redundant rendering.
// Limited to MAX_CACHE_SIZE entries with LRU eviction to prevent unbounded memory growth.
// fallow-ignore-next-line test-only-export -- tests fill the cache to capacity
export const MAX_CACHE_SIZE = 500;

/**
 * Default renderer used only when the extension wiring has not installed a real service.
 * It returns the markdown as literal text, so callers get something displayable without the
 * markup being interpreted.
 */
const fallbackMarkdownRenderer: MarkdownRenderService = {
    render(text) {
        logger.warn('Markdown renderer service missing, returning unrendered markdown');
        return Promise.resolve(textFragmentPreservingBr(text));
    },
    getCached() {
        return undefined;
    },
    clear() {
        // No-op fallback.
    },
};

/**
 * Facet that exposes the extension-owned markdown renderer to widgets and runtime code.
 */
export const markdownRenderServiceFacet = Facet.define<MarkdownRenderService, MarkdownRenderService>({
    combine: (values) => values[0] ?? fallbackMarkdownRenderer,
});

/**
 * Default renderer implementation using instance-local cache and render transport.
 */
class DefaultMarkdownRenderer implements MarkdownRenderService {
    /** Canonical fragments, never handed out directly. `cloneNode` copies are what callers get. */
    private readonly renderCache = new LruMap<string, DocumentFragment>(MAX_CACHE_SIZE);
    private readonly pendingRequests = new Map<string, { promise?: Promise<DocumentFragment> }>();
    private requestIdCounter = 0;
    private generation = 0;

    constructor(private readonly renderMarkup: RenderMarkupFn) {}

    getCached(text: string): DocumentFragment | undefined {
        // Reads refresh recency, so scrolling back through a document keeps the cells viewed
        // most recently, which insertion-order eviction would drop first.
        const cached = this.renderCache.get(text);
        return cached === undefined ? undefined : cloneFragment(cached);
    }

    clear(): void {
        // In-flight requests still resolve for existing callers, but their results are not cached.
        this.renderCache.clear();
        this.pendingRequests.clear();
        this.generation++;
    }

    /**
     * Generate a unique request ID.
     */
    private generateRequestId(): string {
        return `render-${++this.requestIdCounter}-${Date.now()}`;
    }

    /**
     * Render markdown asynchronously.
     * Returns cached content if available, otherwise sends a request to the main plugin.
     */
    async render(markdown: string): Promise<DocumentFragment> {
        const cached = this.getCached(markdown);
        if (cached !== undefined) {
            return cached;
        }

        // Concurrent callers share the request but not its result, so each takes its own copy of
        // the fragment the request resolves to.
        return cloneFragment(await this.renderCanonical(markdown));
    }

    /** The shared, never-inserted fragment for a payload: the cache entry, or the pending one. */
    private renderCanonical(markdown: string): Promise<DocumentFragment> {
        const pending = this.pendingRequests.get(markdown);
        if (pending?.promise) {
            return pending.promise;
        }

        const id = this.generateRequestId();
        const generation = this.generation;
        const pendingRequest: { promise?: Promise<DocumentFragment> } = {};
        const promise = (async () => {
            try {
                const result = await this.renderMarkup(markdown, id);

                if (result && !result.error && typeof result.html === 'string') {
                    // Clean pipeline: sanitize -> post-process
                    const fragment = sanitizeToFragment(result.html);
                    postProcessFragment(fragment);
                    if (this.generation === generation && this.pendingRequests.get(markdown) === pendingRequest) {
                        this.renderCache.set(markdown, fragment);
                    }
                    return fragment;
                }

                return textFragmentPreservingBr(markdown);
            } catch (error) {
                logger.error('Failed to render markdown:', error);
                return textFragmentPreservingBr(markdown);
            } finally {
                if (this.pendingRequests.get(markdown) === pendingRequest) {
                    this.pendingRequests.delete(markdown);
                }
            }
        })();

        pendingRequest.promise = promise;
        this.pendingRequests.set(markdown, pendingRequest);
        return promise;
    }
}

/** Copies a cached fragment so the caller owns nodes it can append without emptying the cache. */
function cloneFragment(fragment: DocumentFragment): DocumentFragment {
    return fragment.cloneNode(true) as DocumentFragment;
}

export function createMarkdownRenderer(renderMarkup: RenderMarkupFn): MarkdownRenderService {
    return new DefaultMarkdownRenderer(renderMarkup);
}
