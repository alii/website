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
 * A layout only fits a column that's the right number of ems wide. On phones we change the text size a little
 * so that it always is, which means we only need two of these instead of one for every phone.
 *
 * Any other size of screen isn't justified. Each of these makes the page bigger, and hardly anyone has one.
 */
export const layouts: readonly Layout[] = [
	{id: 'a', font: 'lora', ems: 20.5},
	{id: 'b', font: 'lora', ems: 23.5},
	{id: 'c', font: 'lora', ems: COLUMN / textSize.lora},
	// The CRT. Its font has to be exactly 16px, so it's only justified when there's room for all of it.
	{id: 'd', font: 'beam', ems: COLUMN / textSize.beam},
];

/** How small and big the text can get on phones */
const SMALLEST = 15.9;
const BIGGEST = 18.3;

/** Spaces are made this much smaller, in ems... */
export const TIGHTEN = 0.04;

/** ...and then this much more if it helps a line fit */
export const SQUEEZE = 0.026;

/** Letters can be moved apart or together by up to three of these, in ems */
export const LETTER_STEP = 0.0058;

const roots: Record<Font, string> = {
	lora: 'html:not(.crt-wait, .crt-on)',
	beam: '.crt-on',
};

const round = (n: number) => Number(n.toFixed(4));

function layoutCss({id, font, ems}: Layout) {
	const isFull = ems * textSize[font] === COLUMN;
	const justified = `${roots[font]} .justified`;

	const resize = isFull
		? ''
		: `@container column (${round(SMALLEST * ems)}px <= width < ${round(BIGGEST * ems)}px) {
			${roots[font]} .prose { font-size: calc(100cqw / ${ems}); }
		}`;

	const letterSpacing = [-3, -2, -1, 1, 2, 3].map(
		steps => `${justified} [data-fit*='${id}${steps + 3}'] {
			letter-spacing: ${round(steps * LETTER_STEP)}em;
		}`,
	);

	// If someone has made the text bigger, the column isn't this many ems wide any more, so this doesn't apply
	return `${resize} @container post (width >= ${round(ems - 0.02)}em)${isFull ? '' : ` and (width < ${round(ems + 0.2)}em)`} {
		${justified} {
			text-align: justify;
			text-wrap-style: auto;
			white-space: nowrap;
			word-spacing: -${round(TIGHTEN + SQUEEZE)}em;
		}

		${justified} [data-end*='${id}'] {
			display: inline;
			white-space: normal;
			--hang: calc(var(--${font}, 0em) - var(--${id}, 0em));
		}

		${justified} [data-fit*='${id}-'] {
			word-spacing: -${TIGHTEN}em;
		}

		${font === 'lora' ? letterSpacing.join('') : ''}
	}`;
}

export const justifyCss = layouts.map(layoutCss).join('').replace(/\s+/g, ' ');
