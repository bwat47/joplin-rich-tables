import DOMPurify from 'dompurify';

const IFRAME_TAG = 'iframe';

/**
 * Tags dropped on top of DOMPurify's defaults.
 *
 * `form` is default-allowed but has no use inside a table cell, and DOMPurify avoids adopting the
 * nodes it returns precisely because a form element's internal state (its past names map) survives
 * the move between documents. Removing it keeps that out of the fragment we adopt.
 */
const FORBIDDEN_TAGS = ['form'];

const YOUTUBE_EMBED_ALLOWED_HOSTS = new Set<string>([
    'www.youtube-nocookie.com',
    'youtube-nocookie.com',
    'www.youtube.com',
    'youtube.com',
]);

const YOUTUBE_EMBED_PATH_REGEX = /^\/embed\/[\w-]{11}$/;

function isAllowedYouTubeEmbedSrc(src: string): boolean {
    try {
        const url = new URL(src, 'https://invalid.example');
        if (url.protocol !== 'https:') {
            return false;
        }

        if (!YOUTUBE_EMBED_ALLOWED_HOSTS.has(url.hostname)) {
            return false;
        }

        return YOUTUBE_EMBED_PATH_REGEX.test(url.pathname);
    } catch {
        return false;
    }
}

/**
 * Configure DOMPurify hooks once globally to avoid re-adding them on every render.
 */
DOMPurify.addHook('afterSanitizeElements', (node) => {
    // Only allow trusted YouTube embed iframes; remove everything else.
    if (node instanceof Element && node.tagName === 'IFRAME') {
        const src = node.getAttribute('src');
        if (!src || !isAllowedYouTubeEmbedSrc(src)) {
            node.remove();
        }
    }
});

/**
 * Sanitize HTML rendered by Joplin to ensure security and fix display issues.
 * - Allows specific attributes needed for internal links/images/videos
 * - Allows unknown protocols (DOMPurify still strips script-like and non-image data: URIs), which
 *   renderMarkup output relies on: joplin-content:// resources on desktop, file:// resources on
 *   mobile, blob: media on web, and Markdown links with custom schemes, which Joplin supports and
 *   opens via openItem. Joplin's own sanitizer has already filtered hrefs in raw HTML.
 * - Drops `<form>`, which DOMPurify allows by default
 * - Relies on DOMPurify's safe defaults to block dangerous tags/attributes
 *
 * Returns nodes rather than a string: DOMPurify has to parse the markup either way, so handing
 * back the tree it already built saves serializing it and parsing it again to display it. The
 * nodes belong to DOMPurify's own document until something appends them, which adopts them.
 * Throws if DOMPurify cannot parse the input.
 */
export function sanitizeToFragment(html: string): DocumentFragment {
    // ALLOW_UNKNOWN_PROTOCOLS is needed for renderMarkup's resource URLs and custom-scheme links; see above.
    const fragment = DOMPurify.sanitize(html, {
        RETURN_DOM_FRAGMENT: true,
        ALLOW_UNKNOWN_PROTOCOLS: true,
        ADD_TAGS: [IFRAME_TAG],
        ADD_ATTR: [
            'data-resource-id',
            'data-note-id',
            'data-item-id',
            'data-from-md',
            'src',
            'title',
            'frameborder',
            'allowfullscreen',
            'allow',
            'loading',
            'referrerpolicy',
        ],
        FORBID_TAGS: FORBIDDEN_TAGS,
        FORBID_ATTR: ['srcdoc'],
    });
    if (!fragment) {
        // DOMPurify returns null when it cannot parse the input; callers fall back to plain text.
        throw new Error('DOMPurify could not sanitize rendered HTML');
    }
    return fragment;
}
