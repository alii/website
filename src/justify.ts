import {GlobalFonts, createCanvas} from '@napi-rs/canvas';
import {addHyphenation, addOpticalMargins, breakLines, prepare, type Run} from 'fast-justify';
import {createHyphenator} from 'fast-justify/english';
import path from 'node:path';
import {layouts, textSize, TIGHTEN, type Font} from './justify-css';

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
const MAX_GAP = 3.25;

/** If a line needs more than that to reach the edge, it uses this much instead and stops early */
const SHORT_LINE_GAP = 0.6;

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

	const maxGap = MAX_GAP * prepared.space;

	return (width: number) => {
		const {lines, demerits} = breakLines(prepared, width, {
			shrink: 0,
			letterSpacing: 0,
			hangQuotes: 0,
			hangPunctuation: 0.8,
		});

		return {
			demerits,
			hasBigGaps: lines.some(line => line.wordSpacing > maxGap),
			overflows: lines.some(line => line.residual < -1),
			ends: lines.slice(0, -1).map(line => {
				const spare = line.width + line.endHang - line.naturalWidth;
				const gap = SHORT_LINE_GAP * prepared.space;
				const last = line.end - 1;

				return {
					position: prepared.starts![last]! + (line.endOffset ?? prepared.words[last]!.length),
					hyphen: line.isHyphenated,
					hang: line.endHang,
					short: line.wordSpacing > maxGap ? spare * (1 - gap / line.wordSpacing) : 0,
				};
			}),
		};
	};
}

/** Where lines can end, by position in the paragraph's text. Null if the paragraph won't fit. */
function findLineEnds(runs: readonly Run<Style>[]): Map<number, LineEnd> | null {
	const found = new Map<number, LineEnd>();

	// Code is easier to read in one piece
	const withWholeCode = runs.map(run =>
		run.style === 'code' ? {...run, text: run.text.replaceAll(' ', '\u00a0')} : run,
	);

	const whole = {
		lora: measureParagraph(withWholeCode, 'lora'),
		beam: measureParagraph(withWholeCode, 'beam'),
	};
	const split = {lora: measureParagraph(runs, 'lora'), beam: measureParagraph(runs, 'beam')};

	for (const {id, font, ems} of layouts) {
		const width = ems * textSize[font];
		let lines = whole[font](width);

		// ...unless moving all of it to the next line leaves big gaps in this one
		if (lines.hasBigGaps || lines.overflows) {
			const splitLines = split[font](width);
			if (splitLines.demerits < lines.demerits) lines = splitLines;
		}

		if (lines.overflows) return null;

		for (const {position, hyphen, hang, short} of lines.ends) {
			const end = found.get(position) ?? new LineEnd(hyphen);
			end.add(id, font, hang, short);
			found.set(position, end);
		}
	}

	return found;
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

	const ends = findLineEnds(runs);
	if (!ends || ends.size === 0) return `<p>${html}</p>`;

	let offset = 0;
	let out = '';

	for (const token of tokens) {
		if (token.startsWith('<')) {
			out += token;
			continue;
		}

		for (const char of decode(token).split('')) {
			const end = ends.get(offset++);
			const isSpace = char === ' ';
			if (end) out += end.html(isSpace);
			if (!end || !isSpace) out += encode(char);
		}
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
