// The parts of WebUSB we use. TypeScript doesn't ship types for it.

interface USBEndpoint {
	readonly endpointNumber: number;
	readonly direction: 'in' | 'out';
	readonly type: 'bulk' | 'interrupt' | 'isochronous';
}

interface USBInterface {
	readonly interfaceNumber: number;
	readonly alternate: {readonly interfaceClass: number; readonly endpoints: readonly USBEndpoint[]};
}

interface USBDevice {
	readonly productName?: string;
	readonly configuration: {readonly interfaces: readonly USBInterface[]} | null;
	open(): Promise<void>;
	close(): Promise<void>;
	selectConfiguration(value: number): Promise<void>;
	claimInterface(number: number): Promise<void>;
	transferIn(
		endpoint: number,
		length: number,
	): Promise<{readonly data?: DataView; readonly status: 'ok' | 'stall' | 'babble'}>;
	transferOut(
		endpoint: number,
		data: Uint8Array<ArrayBuffer>,
	): Promise<{readonly status: 'ok' | 'stall'}>;
}

interface USB extends EventTarget {
	requestDevice(options: {
		readonly filters: readonly {readonly vendorId: number}[];
	}): Promise<USBDevice>;
}

interface Navigator {
	readonly usb?: USB;
}
