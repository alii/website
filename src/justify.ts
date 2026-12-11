import {GlobalFonts, createCanvas} from '@napi-rs/canvas';
import {
	addHyphenation,
	addOpticalMargins,
	breakLines,
	getLineText,
	prepare,
	type Run,
} from 'fast-justify';
import {createHyphenator} from 'fast-justify/english';
import path from 'node:path';
import {layouts, LETTER_STEP, SQUEEZE, textSize, TIGHTEN, type Font} from './justify-css';

// Justifies posts on the server, so the browser doesn't need any JavaScript for it.
//
// fast-justify picks where each line should end, and we mark those places in the HTML. CSS makes the browser
// break there, and `text-align: justify` fills in the spaces. Because the browser does the last bit, it
// doesn't matter if we measure a word slightly wrong.
//
// We don't know how big the screen will be, so there are a few different layouts. Each place where a line can
// end says which layouts it's for, and the CSS picks one.

interface Typeface {
	readonly codeSize: number;
	readonly text: (weight: number) => string;
	readonly code: string;
}

const typefaces: Record<Font, Typeface> = {
	lora: {
		codeSize: textSize.lora * 0.875,
		text: weight => `${weight} 100px "Justify Lora"`,
		code: '100px "Justify Iosevka"',
	},
	beam: {
		codeSize: textSize.beam,
		text: weight => `100px "Justify Beam ${weight < 600 ? 400 : 700}"`,
		code: '100px "Justify Beam Mono"',
	},
};

const CODE_PADDING = 4;

/** The most extra space to put between words, compared to how wide a space usually is */
const MAX_GAP = 2;

/** If a line needs more than that to reach the edge, it uses this much instead and stops early */
const SHORT_LINE_GAP = 0.4;

/** The furthest that punctuation can stick out past the edge, in ems */
const MAX_HANG = 0.3;

for (const [file, name] of [
	['lora-latin', 'Justify Lora'],
	['iosevka-latin-400', 'Justify Iosevka'],
	['beam-400', 'Justify Beam 400'],
	['beam-700', 'Justify Beam 700'],
	['beam-mono', 'Justify Beam Mono'],
]) {
	GlobalFonts.registerFromPath(path.join(process.cwd(), 'public', 'fonts', `${file}.woff2`), name);
}

const canvas = createCanvas(1, 1).getContext('2d');

type Style = 'code' | number;

function measureWith(font: Font) {
	const typeface = typefaces[font];

	return (text: string, style: Style = 400) => {
		canvas.font = style === 'code' ? typeface.code : typeface.text(style);
		const width = canvas.measureText(text).width / 100;
		if (style === 'code') return width * typeface.codeSize + (text === ' ' ? 0 : CODE_PADDING * 2);
		return (width - (text === ' ' ? TIGHTEN : 0)) * textSize[font];
	};
}

const hyphenateWord = createHyphenator({minWordLength: 6, minLeft: 2, minRight: 3});

/** Leaves names in one piece */
const hyphenate = (word: string) => (/\p{Lu}/u.test(word) ? [word] : hyphenateWord(word));

// How heavy each tag's text is, or null if it's the same as whatever it's inside
const inline: Record<string, Style | null> = {
	a: 500,
	strong: 600,
	b: 700,
	em: null,
	i: null,
	code: 'code',
};

const VOID = new Set([
	'area',
	'br',
	'col',
	'embed',
	'hr',
	'img',
	'input',
	'link',
	'source',
	'track',
	'wbr',
]);

// React escapes these five, and nothing else
const entities: Record<string, string> = {
	'&amp;': '&',
	'&lt;': '<',
	'&gt;': '>',
	'&quot;': '"',
	'&#x27;': "'",
};
const decode = (html: string) =>
	html.replace(/&(?:amp|lt|gt|quot|#x27);/g, entity => entities[entity]!);
const encode = (text: string) =>
	text.replace(/[&<>"']/g, char =>
		Object.keys(entities).find(entity => entities[entity] === char)!,
	);

const tokenize = (html: string) => html.match(/<[^>]+>|[^<]+/g) ?? [];
const tagName = (token: string) => /^<\/?([a-z0-9]+)/i.exec(token)?.[1] ?? '';

/** Somewhere a line can end */
class LineEnd {
	#layouts = '';
	readonly #variables = new Map<string, number>();

	public constructor(private readonly hyphen: boolean) {}

	public add(id: string, font: Font, hang: number, short: number) {
		const size = textSize[font];
		this.#layouts += id;
		if (hang > 0) this.#variables.set(`--${font}`, hang / size);
		if (short > 0) this.#variables.set(`--${id}`, short / size);
	}

	public html(isSpace: boolean) {
		const variables = [...this.#variables].map(([name, ems]) => `${name}:${ems.toFixed(2)}em`);
		const style = variables.length > 0 ? ` style="${variables.join(';')}"` : '';
		const attributes = `data-end="${this.#layouts}"${style}`;

		if (isSpace) return `<span ${attributes}> </span>`;
		return `<span class="inside-word${this.hyphen ? ' hyphen' : ''}" ${attributes}><wbr/></span>`;
	}
}

/** Measures a paragraph, so it can be laid out at any width */
function measureParagraph(runs: readonly Run<Style>[], font: Font) {
	const measure = measureWith(font);

	const code: {start: number; end: number}[] = [];
	let offset = 0;
	for (const run of runs) {
		const start = offset;
		offset += run.text.length;
		if (run.style === 'code') code.push({start, end: offset});
	}

	let prepared = prepare(runs, measure);

	const codeInWord = prepared.words.map((word, i) => {
		const start = prepared.starts![i]!;
		return code.findLast(span => span.start < start + word.length && span.end > start);
	});

	prepared = addHyphenation(
		prepared,
		(word, i) => (codeInWord[i] ? [word] : hyphenate(word)),
		measure,
	);

	prepared = addOpticalMargins(prepared, text => ({
		start: 0,
		end: text === '-' ? measure('-') * 0.7 : 0,
	}));

	// Punctuation after some code can stick out, but not the code's own, which is inside its box
	codeInWord.forEach((span, i) => {
		const word = prepared.words[i]!;
		const endsInCode = span && span.end >= prepared.starts![i]! + word.length;
		const max = endsInCode ? 0 : MAX_HANG * textSize[font];
		prepared.endHangs[i] = Math.min(prepared.endHangs[i]!, max);
	});

	const size = textSize[font];
	const letterSpacing = font === 'lora' ? LETTER_STEP * 3 * size : 0;

	return (width: number) => {
		const {lines, demerits} = breakLines(prepared, width, {
			shrink: (SQUEEZE * size) / prepared.space,
			letterSpacing,
			hangQuotes: 0,
			hangPunctuation: 0.8,
			// This would avoid very short last lines, but by leaving big gaps in the others
			lastLineFill: 0,
		});

		return {
			demerits,
			hasBigGaps: lines.some(line => line.wordSpacing > MAX_GAP * prepared.space),
			overflows: lines.some(line => line.residual < -1),
			lines: lines.map(line => {
				const last = line.end - 1;
				const isShort = line.wordSpacing > MAX_GAP * prepared.space;
				const spaces = getLineText(prepared, line).match(/[ \u00a0]/g)?.length ?? 0;
				const spare = line.width + line.endHang - line.naturalWidth;

				return {
					end: prepared.starts![last]! + (line.endOffset ?? prepared.words[last]!.length),
					isLast: line.isLast,
					isSqueezed: line.wordSpacing < 0,
					isHyphenated: line.isHyphenated,
					hang: line.endHang,
					// How far from the edge the line stops
					short: isShort ? spare - spaces * SHORT_LINE_GAP * prepared.space : 0,
					// Rounded down, because the browser can make up for too little space but not too much
					letterSteps: isShort ? 0 : Math.floor(line.letterSpacing / (LETTER_STEP * size) + 0.01),
				};
			}),
		};
	};
}

interface Plan {
	/** Where lines can end, by position in the text */
	readonly ends: Map<number, LineEnd>;
	/** How to space out the text up to each position, for each layout */
	readonly fits: {readonly end: number; readonly fit: string}[][];
}

/** Lays out a paragraph. Null if it won't fit. */
function planParagraph(runs: readonly Run<Style>[]): Plan | null {
	const ends = new Map<number, LineEnd>();

	// Code is easier to read in one piece
	const withWholeCode = runs.map(run =>
		run.style === 'code' ? {...run, text: run.text.replaceAll(' ', '\u00a0')} : run,
	);

	const whole = {
		lora: measureParagraph(withWholeCode, 'lora'),
		beam: measureParagraph(withWholeCode, 'beam'),
	};
	const split = {lora: measureParagraph(runs, 'lora'), beam: measureParagraph(runs, 'beam')};

	const fits = [];

	for (const {id, font, ems} of layouts) {
		const width = ems * textSize[font];
		let layout = whole[font](width);

		// ...unless moving all of it to the next line leaves big gaps in this one
		if (layout.hasBigGaps || layout.overflows) {
			const splitLayout = split[font](width);
			if (splitLayout.demerits < layout.demerits) layout = splitLayout;
		}

		if (layout.overflows) return null;

		for (const line of layout.lines) {
			if (line.isLast) continue;
			const end = ends.get(line.end) ?? new LineEnd(line.isHyphenated);
			end.add(id, font, line.hang, line.short);
			ends.set(line.end, end);
		}

		fits.push(
			layout.lines.map(({end, isLast, isSqueezed, letterSteps}) => {
				// The last line doesn't get justified, so its spaces shouldn't be squeezed unless they have to be
				if (isLast && !isSqueezed) return {end, fit: `${id}-`};
				if (letterSteps === 0 || font === 'beam') return {end, fit: ''};
				return {end, fit: `${id}${letterSteps + 3}`};
			}),
		);
	}

	return {ends, fits};
}

function justifyParagraph(html: string): string {
	const tokens = tokenize(html);
	const styles: Style[] = [400];
	const runs: Run<Style>[] = [];

	for (const token of tokens) {
		if (!token.startsWith('<')) {
			runs.push({text: decode(token), style: styles.at(-1)!});
		} else if (token.startsWith('</')) {
			styles.pop();
		} else {
			const style = inline[tagName(token)];
			// Something we don't know how to measure
			if (style === undefined) return `<p>${html}</p>`;
			styles.push(style ?? styles.at(-1)!);
		}
	}

	const plan = planParagraph(runs);
	if (!plan || plan.ends.size === 0) return `<p>${html}</p>`;

	const fitAt = (position: number) =>
		plan.fits.map(lines => lines.find(line => position < line.end)?.fit ?? '').join('');

	let offset = 0;
	let out = '';

	for (const token of tokens) {
		if (token.startsWith('<')) {
			out += token;
			continue;
		}

		const text = decode(token);
		let from = 0;
		const flush = (to: number) => {
			if (to <= from) return;
			const fit = fitAt(offset + from);
			const piece = encode(text.slice(from, to));
			out += fit ? `<span data-fit="${fit}">${piece}</span>` : piece;
			from = to;
		};

		for (let i = 0; i < text.length; i++) {
			const end = plan.ends.get(offset + i);
			if (!end) continue;
			flush(i);
			const isSpace = text[i] === ' ';
			out += end.html(isSpace);
			if (isSpace) from++;
		}

		flush(text.length);
		offset += text.length;
	}

	return `<p class="justified">${out}</p>`;
}

/** Justifies a post. Only its own paragraphs, and not ones inside things like notes and quotes. */
export function justify(html: string): string {
	let depth = 0;
	let out = '';
	let paragraph: string | null = null;

	for (const token of tokenize(html)) {
		const isTag = token.startsWith('<');
		const closes = token.startsWith('</');

		if (paragraph !== null && token === '</p>') {
			out += justifyParagraph(paragraph);
			paragraph = null;
		} else if (paragraph !== null) {
			paragraph += token;
		} else if (depth === 0 && token === '<p>') {
			paragraph = '';
		} else {
			out += token;
			if (closes) depth--;
			else if (isTag && !token.endsWith('/>') && !VOID.has(tagName(token))) depth++;
		}
	}

	return out;
}
