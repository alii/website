import {prop, whiteBalances, type Settings} from './settings';

/** The properties that hold the developing settings and start it. */
export const develops = {profile: 0xd185, start: 0xd183} as const;

/** The camera wants 32 bit numbers at a fixed place, one per setting, in its own order. */
const TABLE = 0x1fd;

const cell = {
	dynamicRange: 6,
	whiteBalanceFrom: 11,
	whiteBalance: 12,
} as const;

const cells: readonly (readonly [code: number, cell: number, signed: boolean])[] = [
	[prop.film, 8, false],
	[prop.grain, 9, false],
	[prop.chrome, 10, false],
	[prop.whiteBalance, cell.whiteBalance, false],
	[prop.red, 13, true],
	[prop.blue, 14, true],
	[prop.kelvin, 15, false],
	[prop.highlight, 16, true],
	[prop.shadow, 17, true],
	[prop.colour, 18, true],
	[prop.sharpness, 19, true],
	[prop.noise, 20, false],
	[prop.warmCool, 23, true],
	[prop.smoothSkin, 24, false],
	[prop.chromeBlue, 25, false],
	[prop.magentaGreen, 26, true],
	[prop.clarity, 27, true],
];

export function patchProfile(shot: Uint8Array, settings: Settings) {
	const profile = shot.slice();
	const view = new DataView(profile.buffer);
	const put = (index: number, value: number) => {
		const at = TABLE + index * 4;
		if (at + 4 <= profile.length) view.setInt32(at, value, true);
	};

	for (const [code, index, signed] of cells) {
		const value = settings.get(code);
		if (value !== undefined) put(index, signed ? (value << 16) >> 16 : value);
	}
	// 2 means use our white balance instead of the photo's
	if (settings.get(prop.whiteBalance) !== undefined) put(cell.whiteBalanceFrom, 2);
	if (settings.get(prop.whiteBalance) !== whiteBalances.Kelvin) put(15, 0);

	// Asking for more range than the photo was shot with turns it green
	const had = view.getInt32(TABLE + cell.dynamicRange * 4, true);
	const wanted = settings.get(prop.dynamicRange) ?? had;
	put(cell.dynamicRange, Math.min(wanted, had));
	return {profile, limited: wanted > had};
}

/** The camera that took a raw photo, or null if it isn't a Fujifilm raw photo. */
export function rawModel(photo: Uint8Array): string | null {
	const text = (from: number, to: number) =>
		new TextDecoder('latin1').decode(photo.subarray(from, to)).replace(/\0.*$/, '');
	return text(0, 15) === 'FUJIFILMCCD-RAW' ? text(28, 60).trim() : null;
}

/** Describes the photo we're about to send. The camera only accepts this name and type. */
export function rawInfo(size: number) {
	const name = 'FUP_FILE.dat';
	const bytes = new Uint8Array(52 + 1 + (name.length + 1) * 2 + 3);
	const view = new DataView(bytes.buffer);
	view.setUint16(4, 0xf802, true);
	view.setUint32(8, size, true);
	bytes[52] = name.length + 1;
	for (let i = 0; i < name.length; i++) view.setUint16(53 + i * 2, name.charCodeAt(i), true);
	return bytes;
}
