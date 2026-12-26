/**
 * The settings in one of the camera's custom slots, and the numbers it stores them as.
 * These were worked out by https://github.com/ILFforever/fujifilm-ptp-recipes and
 * https://github.com/eggricesoy/filmkit, then checked on an X100VI.
 */
export const prop = {
	slot: 0xd18c,
	name: 0xd18d,
	dynamicRange: 0xd190,
	rangePriority: 0xd191,
	film: 0xd192,
	warmCool: 0xd193,
	magentaGreen: 0xd194,
	grain: 0xd195,
	chrome: 0xd196,
	chromeBlue: 0xd197,
	smoothSkin: 0xd198,
	whiteBalance: 0xd199,
	red: 0xd19a,
	blue: 0xd19b,
	kelvin: 0xd19c,
	highlight: 0xd19d,
	shadow: 0xd19e,
	colour: 0xd19f,
	sharpness: 0xd1a0,
	noise: 0xd1a1,
	clarity: 0xd1a2,
} as const;

export const films = {
	'Provia': 1,
	'Velvia': 2,
	'Astia': 3,
	'Pro Neg. Hi': 4,
	'Pro Neg. Std': 5,
	'Monochrome': 6,
	'Monochrome+Ye': 7,
	'Monochrome+R': 8,
	'Monochrome+G': 9,
	'Sepia': 10,
	'Classic Chrome': 11,
	'Acros': 12,
	'Acros+Ye': 13,
	'Acros+R': 14,
	'Acros+G': 15,
	'Eterna': 16,
	'Classic Neg.': 17,
	'Eterna Bleach Bypass': 18,
	'Nostalgic Neg.': 19,
	'Reala Ace': 20,
} as const;

export const grains = {
	'Off': 1,
	'Weak, small': 2,
	'Strong, small': 3,
	'Weak, large': 4,
	'Strong, large': 5,
} as const;

export const strengths = {Off: 1, Weak: 2, Strong: 3} as const;

export const whiteBalances = {
	'Auto': 2,
	'White priority': 0x8020,
	'Ambience priority': 0x8021,
	'Daylight': 4,
	'Incandescent': 6,
	'Underwater': 8,
	'Fluorescent 1': 0x8001,
	'Fluorescent 2': 0x8002,
	'Fluorescent 3': 0x8003,
	'Shade': 0x8006,
	'Kelvin': 0x8007,
	'Custom 1': 0x8008,
	'Custom 2': 0x8009,
	'Custom 3': 0x800a,
} as const;

/** Noise reduction from -4 to +4. The camera's numbers for it aren't in order. */
const noises = [0x8000, 0x7000, 0x4000, 0x3000, 0x2000, 0x1000, 0x0000, 0x6000, 0x5000];

/** Property codes and their raw 16 bit values. */
export type Settings = ReadonlyMap<number, number>;

export interface Look {
	readonly film: keyof typeof films;
	readonly dynamicRange: 100 | 200 | 400;
	readonly grain: keyof typeof grains;
	readonly chrome: keyof typeof strengths;
	readonly chromeBlue: keyof typeof strengths;
	readonly whiteBalance: Exclude<keyof typeof whiteBalances, 'Kelvin'> | number;
	readonly red: number;
	readonly blue: number;
	readonly highlight: number;
	readonly shadow: number;
	/** Black and white films don't have this. */
	readonly colour?: number;
	readonly sharpness: number;
	readonly noise: number;
	readonly clarity: number;
}

const u16 = (value: number) => value & 0xffff;
const tenths = (value: number) => u16(Math.round(value * 10));

export function isBlackAndWhite(film: number | undefined) {
	return film !== undefined && ((film >= 6 && film <= 10) || (film >= 12 && film <= 15));
}

export function encode(look: Look): Settings {
	const film = films[look.film];
	const kelvin = typeof look.whiteBalance === 'number' ? look.whiteBalance : undefined;

	const settings = new Map<number, number>([
		[prop.film, film],
		[prop.rangePriority, 0],
		[prop.dynamicRange, look.dynamicRange],
		[prop.grain, grains[look.grain]],
		[prop.chrome, strengths[look.chrome]],
		[prop.chromeBlue, strengths[look.chromeBlue]],
		[prop.smoothSkin, strengths.Off],
		[
			prop.whiteBalance,
			typeof look.whiteBalance === 'number'
				? whiteBalances.Kelvin
				: whiteBalances[look.whiteBalance],
		],
		[prop.red, u16(look.red)],
		[prop.blue, u16(look.blue)],
		[prop.highlight, tenths(look.highlight)],
		[prop.shadow, tenths(look.shadow)],
		[prop.sharpness, tenths(look.sharpness)],
		[prop.noise, noises[look.noise + 4]!],
		[prop.clarity, tenths(look.clarity)],
	]);
	if (kelvin !== undefined) settings.set(prop.kelvin, kelvin);
	if (look.colour !== undefined) settings.set(prop.colour, tenths(look.colour));
	if (isBlackAndWhite(film)) settings.set(prop.warmCool, 0).set(prop.magentaGreen, 0);
	return settings;
}

const signed = (raw: number) => (raw << 16) >> 16;
const dial = (value: number) => (value > 0 ? `+${value}` : String(value).replace('-', '−'));

function label(names: Readonly<Record<string, number>>, value: number | undefined) {
	return Object.entries(names).find(([, code]) => code === value)?.[0] ?? 'Unknown';
}

export function filmName(settings: Settings) {
	return label(films, settings.get(prop.film));
}

/** Everything in a slot, in words, in the order the camera's menu has it. */
export function describe(settings: Settings): readonly (readonly [string, string])[] {
	const tenth = (code: number) => dial(signed(settings.get(code) ?? 0) / 10);
	const mono = isBlackAndWhite(settings.get(prop.film));
	const priority = settings.get(prop.rangePriority) ?? 0;
	const range = settings.get(prop.dynamicRange);
	const wb = settings.get(prop.whiteBalance);
	const shift = `${dial(signed(settings.get(prop.red) ?? 0))} red, ${dial(signed(settings.get(prop.blue) ?? 0))} blue`;
	const noise = noises.indexOf(settings.get(prop.noise) ?? 0x2000);

	return [
		['Film simulation', filmName(settings)],
		['Grain', settings.get(prop.grain) === 6 ? 'Off' : label(grains, settings.get(prop.grain))],
		...(mono
			? []
			: ([
					['Colour chrome', label(strengths, settings.get(prop.chrome))],
					['Colour chrome blue', label(strengths, settings.get(prop.chromeBlue))],
				] as const)),
		[
			'White balance',
			`${wb === whiteBalances.Kelvin ? `${settings.get(prop.kelvin)}K` : label(whiteBalances, wb)}, ${shift}`,
		],
		...(priority !== 0
			? ([['Dynamic range', 'Priority mode']] as const)
			: ([
					['Dynamic range', range === 0 || range === 0xffff ? 'Auto' : `DR${range}`],
					['Highlights', tenth(prop.highlight)],
					['Shadows', tenth(prop.shadow)],
				] as const)),
		...(mono ? [] : ([['Colour', tenth(prop.colour)]] as const)),
		['Sharpness', tenth(prop.sharpness)],
		['Noise reduction', noise === -1 ? 'Unknown' : dial(noise - 4)],
		['Clarity', tenth(prop.clarity)],
	];
}
