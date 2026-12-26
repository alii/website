/**
 * Talks to a camera over WebUSB using PTP, the protocol cameras use to send photos to
 * computers. Every message is a 12 byte header (length, type, code, transaction id)
 * followed by parameters or data.
 */

const FUJIFILM = 0x04cb;
const STILL_IMAGE = 6;

const COMMAND = 1;
const DATA = 2;
const RESPONSE = 3;

const GET_DEVICE_INFO = 0x1001;
const OPEN_SESSION = 0x1002;
const CLOSE_SESSION = 0x1003;
const GET_OBJECT_HANDLES = 0x1007;
const GET_OBJECT = 0x1009;
const DELETE_OBJECT = 0x100b;
const GET_PROP = 0x1015;
const SET_PROP = 0x1016;
const SEND_RAW_INFO = 0x900c;
const SEND_RAW = 0x900d;

export const OK = 0x2001;
export const NOT_SUPPORTED = 0x200a;
const SESSION_ALREADY_OPEN = 0x201e;

const TIMEOUT = 5000;
const BUSY_WAIT = 120_000;
const SLOW_TIMEOUT = 60_000;
const CHUNK = 512 * 1024;

export type ProblemKind = 'cancelled' | 'busy' | 'usb-mode' | 'lost' | 'refused' | 'photo';

export class CameraProblem extends Error {
	constructor(
		readonly kind: ProblemKind,
		message: string,
	) {
		super(message);
		this.name = 'CameraProblem';
	}
}

function packet(type: number, code: number, id: number, body: Uint8Array) {
	const bytes = new Uint8Array(12 + body.length);
	const view = new DataView(bytes.buffer);
	view.setUint32(0, bytes.length, true);
	view.setUint16(4, type, true);
	view.setUint16(6, code, true);
	view.setUint32(8, id, true);
	bytes.set(body, 12);
	return bytes;
}

/** Finds the model in what the camera says about itself, after some lists we don't need. */
function modelIn(info: Uint8Array<ArrayBuffer>): string | null {
	const view = new DataView(info.buffer, info.byteOffset, info.byteLength);
	try {
		let at = 8;
		const text = () => {
			const length = view.getUint8(at) * 2;
			const bytes = info.subarray(at + 1, at + 1 + length);
			at += 1 + length;
			return new TextDecoder('utf-16le').decode(bytes).replace(/\0.*$/, '');
		};
		text(); // Vendor extensions
		at += 2;
		for (let list = 0; list < 5; list++) at += 4 + view.getUint32(at, true) * 2;
		text(); // Manufacturer
		return text() || null;
	} catch {
		return null;
	}
}

export class Ptp {
	#transaction = 0;

	private constructor(
		readonly device: USBDevice,
		private readonly input: number,
		private readonly output: number,
	) {}

	/**
	 * Shows the browser's camera picker, so call it from a click. If another app has the
	 * camera, this calls onBusy and keeps trying for a while.
	 */
	static async connect(usb: USB, onBusy: () => void): Promise<Ptp> {
		const device = await usb.requestDevice({filters: [{vendorId: FUJIFILM}]}).catch(error => {
			throw error instanceof DOMException && error.name === 'NotFoundError'
				? new CameraProblem('cancelled', 'No camera was picked.')
				: error;
		});

		try {
			await device.open();
			if (!device.configuration) await device.selectConfiguration(1);

			const camera = device.configuration?.interfaces.find(
				({alternate}) => alternate.interfaceClass === STILL_IMAGE,
			);
			const bulk = camera?.alternate.endpoints.filter(({type}) => type === 'bulk');
			const input = bulk?.find(({direction}) => direction === 'in');
			const output = bulk?.find(({direction}) => direction === 'out');
			if (!camera || !input || !output) {
				throw new CameraProblem('usb-mode', 'This camera is in a USB mode we can’t use.');
			}

			await claim(device, camera.interfaceNumber, onBusy);

			const ptp = new Ptp(device, input.endpointNumber, output.endpointNumber);
			const {code} = await ptp.#run(OPEN_SESSION, [1]);
			if (code !== OK && code !== SESSION_ALREADY_OPEN) {
				throw new CameraProblem('lost', 'The camera didn’t want to start talking.');
			}
			return ptp;
		} catch (error) {
			await device.close().catch(() => {});
			throw error instanceof DOMException
				? new CameraProblem('busy', 'The browser couldn’t open the camera.')
				: error;
		}
	}

	async close() {
		await this.#run(CLOSE_SESSION).catch(() => {});
		await this.device.close().catch(() => {});
	}

	/** The camera's own name, like X100VI. Its USB name can just be "USB PTP Camera". */
	async model(): Promise<string> {
		const {code, data} = await this.#run(GET_DEVICE_INFO);
		return (code === OK ? modelIn(data) : null) ?? this.device.productName ?? 'Fujifilm camera';
	}

	async get(prop: number): Promise<{code: number; data: Uint8Array<ArrayBuffer>}> {
		return this.#run(GET_PROP, [prop]);
	}

	async set(prop: number, value: Uint8Array): Promise<number> {
		return (await this.#run(SET_PROP, [prop], value)).code;
	}

	/** Puts a raw photo in the camera's memory, ready to develop. It isn't saved to the card. */
	async sendRaw(info: Uint8Array, photo: Uint8Array): Promise<boolean> {
		if ((await this.#run(SEND_RAW_INFO, [0, 0, 0], info)).code !== OK) return false;
		return (await this.#run(SEND_RAW, [], photo, SLOW_TIMEOUT)).code === OK;
	}

	async listObjects(): Promise<number[]> {
		const {code, data} = await this.#run(GET_OBJECT_HANDLES, [0xffffffff, 0, 0]);
		if (code !== OK || data.length < 4) return [];
		const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
		const count = Math.min(view.getUint32(0, true), (data.length - 4) >> 2);
		return Array.from({length: count}, (_, i) => view.getUint32(4 + i * 4, true));
	}

	async getObject(handle: number) {
		return this.#run(GET_OBJECT, [handle], undefined, SLOW_TIMEOUT);
	}

	async deleteObject(handle: number) {
		await this.#run(DELETE_OBJECT, [handle]);
	}

	async #run(code: number, params: readonly number[] = [], value?: Uint8Array, timeout = TIMEOUT) {
		// OpenSession has to be transaction 0
		const id = this.#transaction++;
		const body = new Uint8Array(params.length * 4);
		const view = new DataView(body.buffer);
		params.forEach((param, i) => view.setUint32(i * 4, param, true));

		try {
			await this.#send(packet(COMMAND, code, id, body));
			if (value) await this.#send(packet(DATA, code, id, value));

			let reply = await this.#receive(timeout);
			let data = new Uint8Array();
			if (reply.type === DATA) {
				data = reply.body;
				reply = await this.#receive(timeout);
			}
			if (reply.type !== RESPONSE || reply.id !== id) throw new Error('Out of step');
			return {code: reply.code, data};
		} catch {
			// We can't tell which reply belongs to which message any more, so give up
			await this.device.close().catch(() => {});
			throw new CameraProblem('lost', 'We lost the camera.');
		}
	}

	async #send(bytes: Uint8Array<ArrayBuffer>) {
		for (let at = 0; at < bytes.length; at += CHUNK) {
			const chunk = bytes.subarray(at, at + CHUNK);
			const {status} = await withTimeout(this.device.transferOut(this.output, chunk), TIMEOUT);
			if (status !== 'ok') throw new Error(status);
		}
	}

	async #receive(timeout: number) {
		let start = await this.#read(timeout);
		while (start.length < 12) {
			const next = await this.#read(timeout);
			const joined = new Uint8Array(start.length + next.length);
			joined.set(start);
			joined.set(next, start.length);
			start = joined;
		}

		const header = new DataView(start.buffer, start.byteOffset, 12);
		const length = header.getUint32(0, true);
		const type = header.getUint16(4, true);
		const code = header.getUint16(6, true);
		const id = header.getUint32(8, true);
		if (length < 12 || length > 200 * 1024 * 1024) throw new Error('Bad length');

		const bytes = new Uint8Array(length);
		bytes.set(start.subarray(0, length));
		for (let at = start.length; at < length;) {
			const next = await this.#read(timeout);
			bytes.set(next.subarray(0, length - at), at);
			at += next.length;
		}
		return {type, code, id, body: bytes.slice(12)};
	}

	async #read(timeout: number) {
		const {status, data} = await withTimeout(this.device.transferIn(this.input, CHUNK), timeout);
		if (status !== 'ok' || !data) throw new Error(status);
		return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
	}
}

/** macOS takes the camera back a second or two after letting go, so we have to be quick. */
async function claim(device: USBDevice, number: number, onBusy: () => void) {
	const giveUp = Date.now() + BUSY_WAIT;
	for (let first = true; ; first = false) {
		try {
			await device.claimInterface(number);
			return;
		} catch {
			if (Date.now() > giveUp) {
				throw new CameraProblem('busy', 'Another app is still using the camera.');
			}
			if (first) onBusy();
			// Browsers can hold on to something for every failed try, so start fresh each time
			await device.close();
			await new Promise(resolve => setTimeout(resolve, 200));
			await device.open();
		}
	}
}

async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new Error('Timed out')), ms);
	});
	return Promise.race([work, late]).finally(() => clearTimeout(timer));
}
