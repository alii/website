import {develops, patchProfile, rawInfo, rawModel} from './develop';
import {CameraProblem, NOT_SUPPORTED, OK, Ptp} from './ptp';
import {isBlackAndWhite, prop, whiteBalances, type Settings} from './settings';

export interface Slot {
	readonly number: number;
	/** Empty if nobody has saved anything here. */
	readonly name: string;
	readonly settings: Settings;
}

/**
 * The camera refuses some settings until others are right, so the order matters. The film
 * goes first, range priority goes before the three it locks, and Kelvin goes straight after
 * white balance.
 */
const writeOrder = [
	prop.film,
	prop.rangePriority,
	prop.dynamicRange,
	prop.warmCool,
	prop.magentaGreen,
	prop.grain,
	prop.chrome,
	prop.chromeBlue,
	prop.smoothSkin,
	prop.whiteBalance,
	prop.kelvin,
	prop.red,
	prop.blue,
	prop.highlight,
	prop.shadow,
	prop.colour,
	prop.sharpness,
	prop.noise,
	prop.clarity,
];

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function fromU16(data: Uint8Array) {
	return data[0]! | (data[1]! << 8);
}

function toU16(value: number) {
	return new Uint8Array([value & 0xff, (value >> 8) & 0xff]);
}

function fromText(data: Uint8Array) {
	const length = Math.min(data[0] ?? 0, (data.length - 1) >> 1);
	return new TextDecoder('utf-16le').decode(data.subarray(1, 1 + length * 2)).replace(/\0.*$/, '');
}

function toText(text: string) {
	const bytes = new Uint8Array(1 + (text.length + 1) * 2);
	bytes[0] = text.length + 1;
	for (let i = 0; i < text.length; i++) bytes.set(toU16(text.charCodeAt(i)), 1 + i * 2);
	return bytes;
}

/** The settings the camera will accept together. It refuses the others. */
function writable(settings: Settings) {
	const mono = isBlackAndWhite(settings.get(prop.film));
	const locked = (settings.get(prop.rangePriority) ?? 0) !== 0;

	return writeOrder.flatMap(code => {
		let value = settings.get(code);
		if (value === undefined) return [];
		if (locked && [prop.dynamicRange, prop.highlight, prop.shadow].some(c => c === code)) return [];
		if (mono && code === prop.colour) return [];
		if (!mono && (code === prop.warmCool || code === prop.magentaGreen)) return [];
		if (code === prop.kelvin && settings.get(prop.whiteBalance) !== whiteBalances.Kelvin) return [];
		// Slots you've never touched read as 6 for no grain, but it only accepts 1
		if (code === prop.grain && value === 6) value = 1;
		return [[code, value] as const];
	});
}

export class Camera {
	private constructor(
		private readonly ptp: Ptp,
		private readonly firstSlot: number,
	) {}

	get model() {
		return this.ptp.device.productName ?? 'Fujifilm camera';
	}

	get device() {
		return this.ptp.device;
	}

	static async connect(usb: USB, onBusy: () => void): Promise<Camera> {
		const ptp = await Ptp.connect(usb, onBusy);
		const slot = await ptp.get(prop.slot);
		if (slot.code !== OK || slot.data.length < 2) {
			await ptp.close();
			throw new CameraProblem('usb-mode', 'The camera is hiding its custom slots.');
		}
		return new Camera(ptp, fromU16(slot.data));
	}

	async close() {
		await this.ptp.set(prop.slot, toU16(this.firstSlot)).catch(() => {});
		await this.ptp.close();
	}

	/** Reads every slot. Some cameras have fewer than seven. */
	async readAll(): Promise<Slot[]> {
		const slots: Slot[] = [];
		for (let number = 1; number <= 7; number++) {
			if (!(await this.#select(number))) break;
			slots.push(await this.#read(number));
		}
		if (slots.length === 0) {
			throw new CameraProblem('usb-mode', 'The camera wouldn’t open any of its custom slots.');
		}
		return slots;
	}

	/** Saves a look in a slot, then reads it back to check. Returns what's really there. */
	async write(number: number, name: string, settings: Settings): Promise<Slot> {
		await this.#mustSelect(number);

		// Naming an empty slot fills it with the camera's current look, so the name goes first
		if ((await this.ptp.set(prop.name, toText(name))) !== OK) {
			throw new CameraProblem('refused', `C${number} wouldn’t take the name “${name}”.`);
		}
		await pause(300);
		await this.#mustSelect(number);

		const wanted = writable(settings);
		const missing = new Set<number>();
		for (const [code, value] of wanted) {
			const now = await this.ptp.get(code);
			if (now.code === NOT_SUPPORTED) missing.add(code);
			else if (now.code !== OK || fromU16(now.data) !== value) {
				await this.ptp.set(code, toU16(value));
			}
		}

		// Look at another slot in between, so we see what was saved
		await this.#select(number === 1 ? 2 : 1);
		await this.#mustSelect(number);
		const saved = await this.#read(number);

		const wrong = wanted.filter(
			([code, value]) => !missing.has(code) && saved.settings.get(code) !== value,
		);
		if (saved.name !== name || wrong.length > 0) {
			const codes = wrong.map(([code]) => code.toString(16)).join(', ') || 'name';
			throw new CameraProblem('refused', `C${number} didn’t save everything (${codes}).`);
		}
		return saved;
	}

	/**
	 * Has the camera develop a raw photo in each look, the way it would have taken it. This
	 * doesn't touch the custom slots. Says true if the photo was shot without enough dynamic
	 * range for the look, in which case we use as much as there is.
	 */
	async develop(
		photo: Uint8Array,
		looks: readonly (readonly [id: string, settings: Settings | null])[],
		onPicture: (id: string, picture: Blob) => void,
	): Promise<boolean> {
		const model = rawModel(photo);
		if (model === null) {
			throw new CameraProblem('photo', 'That isn’t a Fujifilm raw photo.');
		}
		if (model !== this.model) {
			throw new CameraProblem(
				'photo',
				`That photo is from ${model || 'another camera'}. Your ${this.model} can only develop its own.`,
			);
		}
		if (!(await this.ptp.sendRaw(rawInfo(photo.length), photo))) {
			throw new CameraProblem('photo', 'The camera wouldn’t take that photo.');
		}
		const shot = await this.ptp.get(develops.profile);
		if (shot.code !== OK) throw new CameraProblem('photo', 'The camera couldn’t read that photo.');

		let limited = false;
		for (const [id, settings] of looks) {
			const patched = settings ? patchProfile(shot.data, settings) : null;
			limited ||= patched?.limited ?? false;
			onPicture(id, await this.#developOne(patched?.profile ?? shot.data));
		}
		return limited;
	}

	async #developOne(profile: Uint8Array): Promise<Blob> {
		if ((await this.ptp.set(develops.profile, profile)) !== OK) {
			throw new CameraProblem('photo', 'The camera wouldn’t develop that photo.');
		}
		const before = new Set(await this.ptp.listObjects());
		if ((await this.ptp.set(develops.start, toU16(0))) !== OK) {
			throw new CameraProblem('photo', 'The camera wouldn’t develop that photo.');
		}

		for (let tries = 0; tries < 100; tries++) {
			await pause(300);
			const made = (await this.ptp.listObjects()).find(handle => !before.has(handle));
			if (made === undefined) continue;
			const {code, data} = await this.ptp.getObject(made);
			if (code !== OK) break;
			await this.ptp.deleteObject(made);
			return new Blob([data], {type: 'image/jpeg'});
		}
		throw new CameraProblem(
			'photo',
			'The camera got stuck developing that photo. Turn it off and on before you try again.',
		);
	}

	async #mustSelect(number: number) {
		if (!(await this.#select(number))) {
			throw new CameraProblem('refused', `The camera wouldn’t open C${number}.`);
		}
	}

	async #select(number: number) {
		if ((await this.ptp.set(prop.slot, toU16(number))) !== OK) return false;
		await pause(100);
		const {code, data} = await this.ptp.get(prop.slot);
		return code === OK && fromU16(data) === number;
	}

	async #read(number: number): Promise<Slot> {
		const name = await this.ptp.get(prop.name);
		const settings = new Map<number, number>();
		for (const code of writeOrder) {
			const {code: result, data} = await this.ptp.get(code);
			if (result === OK && data.length >= 2) settings.set(code, fromU16(data));
		}
		return {number, name: name.code === OK ? fromText(name.data) : '', settings};
	}
}
