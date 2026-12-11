// The layouts that posts are justified for, and the CSS that picks one. This is apart from justify.ts because
// the browser gets this file too, when you go from one page to another.

export type Font = 'lora' | 'beam';

/** How big the text usually is. Everything's measured at this size. */
export const textSize: Record<Font, number> = {lora: 17, beam: 16};

interface Layout {
	/** One character that stands for this layout in the HTML */
	readonly id: string;
	readonly font: Font;
	/** How wide the column is, in ems */
	readonly ems: number;
}

/** How wide a post is on a big screen: `wrap` in ui.ts, minus its padding */
const COLUMN = 618;

/**
 * A layout only fits a column that's the right number of ems wide. On smaller screens we change the text size
 * a little so that it always is, which means we only need a few of these instead of one for every screen.
 *
 * There aren't any for between a big phone and a tablet. They make the page bigger, and hardly any screens are
 * that size.
 */
export const layouts: readonly Layout[] = [
	{id: 'a', font: 'lora', ems: 18},
	{id: 'b', font: 'lora', ems: 20.5},
	{id: 'c', font: 'lora', ems: 23.5},
	{id: 'd', font: 'lora', ems: COLUMN / textSize.lora},
	// The CRT. Its font has to be exactly 16px, so it's only justified when there's room for all of it.
	{id: 'e', font: 'beam', ems: COLUMN / textSize.beam},
];

/** How small and big the text can get, to fit a layout */
const SMALLEST = 15.9;
const BIGGEST = 18.3;

/** Spaces are made this much smaller, in ems, because the browser can stretch them but not squash them */
export const TIGHTEN = 0.025;

const roots: Record<Font, string> = {
	lora: 'html:not(.crt-wait, .crt-on)',
	beam: '.crt-on',
};

const round = (n: number) => Number(n.toFixed(3));

function layoutCss({id, font, ems}: Layout) {
	const size = textSize[font];
	const root = roots[font];
	const isFull = round(ems * size) === COLUMN;

	const fitted = isFull ? `min(${size}px, 100cqw / ${ems})` : `calc(100cqw / ${ems})`;
	const biggest = isFull ? '' : ` and (width < ${round(BIGGEST * ems)}px)`;
	const resize = `@container column (width >= ${round(SMALLEST * ems)}px)${biggest} {
		${root} .prose { font-size: ${fitted}; }
	}`;

	// If someone has made the text bigger, the column isn't this many ems wide any more, so this doesn't apply
	const upTo = isFull ? '' : ` and (width < ${round(ems + 0.2)}em)`;
	const lines = `@container post (width >= ${round(ems - 0.02)}em)${upTo} {
		${root} .justified {
			text-align: justify;
			text-rendering: geometricPrecision;
			text-wrap-style: auto;
			white-space: nowrap;
			word-spacing: -${TIGHTEN}em;
		}

		${root} .justified [data-end*='${id}'] {
			display: inline;
			white-space: normal;
			--hang: calc(var(--${font}, 0em) - var(--${id}, 0em));
		}
	}`;

	return font === 'lora' ? resize + lines : lines;
}

export const justifyCss = layouts.map(layoutCss).join('').replace(/\s+/g, ' ');
