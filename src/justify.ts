import {GlobalFonts, createCanvas} from '@napi-rs/canvas';
import {addHyphenation, addOpticalMargins, breakLines, prepare, type Run} from 'fast-justify';
import {createHyphenator} from 'fast-justify/english';
import path from 'node:path';

// Justifies posts on the server, so the browser doesn't need any JavaScript for it.
//
// fast-justify picks where each line should end, and we mark those places in the HTML. justify.css
// makes the browser break there, and `text-align: justify` fills in the spaces. Because the browser does
// the last bit, it doesn't matter if we measure a word slightly wrong.
//
// The CRT has its own font, so each paragraph is broken up twice, and the CSS picks which one to use.

/** How wide a post is on a big screen: `wrap` in ui.ts, minus its padding. It's in justify.css too. */
const COLUMN = 618;

/** The browser can stretch spaces but not squash them, so justify.css makes them all this much smaller. */
const TIGHTEN = 0.05;

interface Theme {
	readonly name: string;
	readonly size: number;
	readonly codeSize: number;
	readonly font: (weight: number) => string;
	readonly code: string;
}

const themes: readonly Theme[] = [
	{
		name: 'lora',
		size: 17,
		codeSize: 17 * 0.875,
		font: weight => `${weight} 100px "Justify Lora"`,
		code: '100px "Justify Iosevka"',
	},
	{
		name: 'beam',
		size: 16,
		codeSize: 16,
		font: weight => `100px "Justify Beam ${weight < 600 ? 400 : 700}"`,
		code: '100px "Justify Beam Mono"',
	},
];

const CODE_PADDING = 4;

/** The most extra space to put between words, compared to how wide a space usually is */
const MAX_GAP = 3;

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

function measureWith(theme: Theme) {
	return (text: string, style: Style = 400) => {
		canvas.font = style === 'code' ? theme.code : theme.font(style);
		const width = canvas.measureText(text).width / 100;
		if (style === 'code') return width * theme.codeSize + (text === ' ' ? 0 : CODE_PADDING * 2);
		return width * theme.size - (text === ' ' ? TIGHTEN * theme.size : 0);
	};
}

const hyphenateWord = createHyphenator({minWordLength: 7, minLeft: 3, minRight: 3});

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

interface Break {
	readonly hyphen: boolean;
	/** How far the line sticks out past the edge, in ems, for each theme that breaks here */
	readonly hang: Map<string, number>;
}

function layOut(runs: readonly Run<Style>[], theme: Theme) {
	const measure = measureWith(theme);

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
		const max = endsInCode ? 0 : MAX_HANG * theme.size;
		prepared.endHangs[i] = Math.min(prepared.endHangs[i]!, max);
	});

	const {lines, demerits} = breakLines(prepared, COLUMN, {
		shrink: 0,
		letterSpacing: 0,
		hangQuotes: 0,
		hangPunctuation: 0.8,
		lastLineFill: 0,
	});

	const maxGap = MAX_GAP * prepared.space;
	const shortLineGap = SHORT_LINE_GAP * prepared.space;

	return {
		demerits,
		hasBigGaps: lines.some(line => line.wordSpacing > maxGap),
		ends: lines.slice(0, -1).map(line => {
			// If a line would need big gaps to reach the edge, it stops short of it instead
			const spare = line.width + line.endHang - line.naturalWidth;
			const short = line.wordSpacing > maxGap ? spare * (1 - shortLineGap / line.wordSpacing) : 0;

			return {
				position:
					prepared.starts![line.end - 1]! +
					(line.endOffset ?? prepared.words[line.end - 1]!.length),
				hyphen: line.isHyphenated,
				hang: (line.endHang - short) / theme.size,
			};
		}),
	};
}

/** Where the lines end, as positions in the paragraph's text */
function findBreaks(runs: readonly Run<Style>[]): Map<number, Break> {
	const breaks = new Map<number, Break>();

	// Code is easier to read in one piece
	const withWholeCode = runs.map(run =>
		run.style === 'code' ? {...run, text: run.text.replaceAll(' ', '\u00a0')} : run,
	);

	for (const theme of themes) {
		let layout = layOut(withWholeCode, theme);

		// ...unless moving all of it to the next line leaves big gaps in this one
		if (layout.hasBigGaps) {
			const withSplitCode = layOut(runs, theme);
			if (withSplitCode.demerits < layout.demerits) layout = withSplitCode;
		}

		for (const {position, hyphen, hang} of layout.ends) {
			const found = breaks.get(position) ?? {hyphen, hang: new Map()};
			found.hang.set(theme.name, hang);
			breaks.set(position, found);
		}
	}

	return breaks;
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

	const breaks = findBreaks(runs);
	if (breaks.size === 0) return `<p>${html}</p>`;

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
			if (to > from) out += `<span class="unbroken">${encode(text.slice(from, to))}</span>`;
			from = to;
		};

		for (let i = 0; i < text.length; i++) {
			const found = breaks.get(offset + i);
			if (!found) continue;

			flush(i);
			const classes = [...found.hang.keys()].map(theme => `end-${theme}`).join(' ');
			const hang = [...found.hang]
				.filter(([, amount]) => amount !== 0)
				.map(([theme, amount]) => `--hang-${theme}:${amount.toFixed(3)}em`)
				.join(';');
			const style = hang && ` style="${hang}"`;

			if (/\s/.test(text[i]!)) {
				out += `<span class="${classes}"${style}> </span>`;
				from = i + 1;
			} else {
				if (found.hyphen || hang) {
					out += `<span class="${classes}${found.hyphen ? ' end-hyphen' : ''}"${style}></span>`;
				}
				out += `<wbr class="${classes}"/>`;
			}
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
