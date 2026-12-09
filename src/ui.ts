// Shared Tailwind class presets for the plain-text theme: one narrow centered
// column, warm paper tones, serif headings, no boxes or chrome. Everything is
// Tailwind utilities with `dark:` variants (system dark mode).

export const wrap = 'mx-auto w-full max-w-[650px] px-4';

// page/section headings
export const pageTitle =
	'font-serif text-4xl font-semibold tracking-[-0.01em] text-stone-900 dark:text-stone-100';
export const boxHd =
	'mb-3 text-[13px] font-semibold tracking-wide text-stone-400 dark:text-stone-500';

// muted inline text (dates, metadata)
export const muted = 'text-stone-400 dark:text-stone-500';

// post listing: a plain list
export const listing = '-my-[5px] list-none p-0';

// A link in a list. Give it padding instead of a gap to the next one, so the mouse is always
// on one of them. Only the `rowLabel` inside it changes on hover or focus.
export const row = 'group block no-underline! outline-none!';
export const rowLabel =
	'decoration-inherit [text-decoration-thickness:inherit] outline-offset-4 outline-current group-focus-visible:outline-[1.5px]';
