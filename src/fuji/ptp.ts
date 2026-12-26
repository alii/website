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

const OPEN_SESSION = 0x1002;
const CLOSE_SESSION = 0x1003;
const GET_PROP = 0x1015;
const SET_PROP = 0x1016;

export const OK = 0x2001;
export const NOT_SUPPORTED = 0x200a;
const SESSION_ALREADY_OPEN = 0x201e;

const TIMEOUT = 5000;
const READ_SIZE = 64 * 1024;

export type ProblemKind = 'cancelled' | 'busy' | 'usb-mode' | 'lost' | 'refused';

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

export class Ptp {
	#transaction = 0;

	private constructor(
		readonly device: USBDevice,
		private readonly input: number,
		private readonly output: number,
	) {}

	/** Shows the browser's camera picker, so call it from a click. */
	static async connect(usb: USB): Promise<Ptp> {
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

			await device.claimInterface(camera.interfaceNumber).catch(() => {
				throw new CameraProblem('busy', 'Another app is using the camera.');
			});

			const ptp = new Ptp(device, input.endpointNumber, output.endpointNumber);
			const {code} = await ptp.#run(OPEN_SESSION, 1);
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

	async get(prop: number): Promise<{code: number; data: Uint8Array}> {
		return this.#run(GET_PROP, prop);
	}

	async set(prop: number, value: Uint8Array): Promise<number> {
		return (await this.#run(SET_PROP, prop, value)).code;
	}

	async #run(code: number, param?: number, value?: Uint8Array) {
		// OpenSession has to be transaction 0
		const id = this.#transaction++;
		const params = new Uint8Array(param === undefined ? 0 : 4);
		if (param !== undefined) new DataView(params.buffer).setUint32(0, param, true);

		try {
			await this.#send(packet(COMMAND, code, id, params));
			if (value) await this.#send(packet(DATA, code, id, value));

			let reply = await this.#receive();
			let data: Uint8Array = new Uint8Array();
			if (reply.type === DATA) {
				data = reply.body;
				reply = await this.#receive();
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
		const {status} = await this.#withTimeout(this.device.transferOut(this.output, bytes));
		if (status !== 'ok') throw new Error(status);
	}

	async #receive() {
		let bytes = await this.#read();
		while (bytes.length < 12) bytes = await this.#more(bytes);

		const header = new DataView(bytes.buffer, bytes.byteOffset, 12);
		const length = header.getUint32(0, true);
		const type = header.getUint16(4, true);
		const code = header.getUint16(6, true);
		const id = header.getUint32(8, true);

		while (bytes.length < length) bytes = await this.#more(bytes);
		return {type, code, id, body: bytes.slice(12, length)};
	}

	async #more(bytes: Uint8Array) {
		const next = await this.#read();
		const joined = new Uint8Array(bytes.length + next.length);
		joined.set(bytes);
		joined.set(next, bytes.length);
		return joined;
	}

	async #read(): Promise<Uint8Array> {
		const {status, data} = await this.#withTimeout(this.device.transferIn(this.input, READ_SIZE));
		if (status !== 'ok' || !data) throw new Error(status);
		return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
	}

	async #withTimeout<T>(work: Promise<T>): Promise<T> {
		let timer: ReturnType<typeof setTimeout> | undefined;
		const late = new Promise<never>((_, reject) => {
			timer = setTimeout(() => reject(new Error('Timed out')), TIMEOUT);
		});
		return Promise.race([work, late]).finally(() => clearTimeout(timer));
	}
}
