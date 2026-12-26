import {z} from 'zod';
import type {Slot} from './camera';

const schema = z.object({
	kind: z.literal('fuji-slots'),
	model: z.string(),
	slots: z
		.array(
			z.object({
				number: z.number().int().min(1).max(7),
				name: z.string().regex(/^[\x20-\x7e]{0,25}$/),
				settings: z.record(
					z.string().regex(/^d1[9a][0-9a-f]$/),
					z.number().int().min(0).max(0xffff),
				),
			}),
		)
		.max(7),
});

export function toBackup(model: string, slots: readonly Slot[]): string {
	return JSON.stringify(
		{
			kind: 'fuji-slots',
			model,
			slots: slots.map(({number, name, settings}) => ({
				number,
				name,
				settings: Object.fromEntries([...settings].map(([code, v]) => [code.toString(16), v])),
			})),
		} satisfies z.input<typeof schema>,
		null,
		2,
	);
}

/** Returns null if the file isn't one of our backups. */
export function fromBackup(text: string): {model: string; slots: Slot[]} | null {
	let json: unknown;
	try {
		json = JSON.parse(text);
	} catch {
		return null;
	}
	const {success, data} = schema.safeParse(json);
	if (!success) return null;
	return {
		model: data.model,
		slots: data.slots.map(({number, name, settings}) => ({
			number,
			name,
			settings: new Map(Object.entries(settings).map(([code, v]) => [parseInt(code, 16), v])),
		})),
	};
}
