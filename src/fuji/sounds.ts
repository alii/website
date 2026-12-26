import {defineTheme, play, setTheme, type PlayOptions} from '@anaarsonist/ruido';
import {knock, noise, struck, thud, tick} from '@anaarsonist/ruido/layers';
import {wood} from '@anaarsonist/ruido/themes';

/** The blades snapping one way: a sharp edge, a papery slap and a bit of the body. */
const blades = (offset: number, brightness: number, level: number) => [
	tick(5200 * brightness, {offset, decay: 0.008, peak: 0.5 * level}),
	noise({
		color: 'pink',
		type: 'bandpass',
		frequency: 2300 * brightness,
		q: 0.8,
		attack: 0.001,
		decay: 0.035,
		peak: 0.6 * level,
		offset: offset + 0.003,
	}),
	struck({
		frequency: 1250 * brightness,
		material: 'metal',
		decay: 0.05,
		peak: 0.04 * level,
		hardness: 0,
		offset: offset + 0.002,
	}),
	knock(310 * brightness, {offset, decay: 0.03, peak: 0.16 * level}),
];

/** One tooth of the film advance going past. They speed up a little, like a thumb does. */
const teeth = Array.from({length: 9}, (_, i) => {
	const offset = 0.038 * i - 0.0011 * i * i;
	return [
		tick(3000 + i * 130, {offset, decay: 0.007, peak: 0.34 + i * 0.015}),
		knock(420 + i * 14, {offset, decay: 0.016, peak: 0.07}),
	];
});

export const camera = defineTheme({
	name: 'camera',
	extends: wood,
	cues: {
		/** One click of a dial, for going from slot to slot. */
		dial: {
			gain: 1.6,
			vary: {pitch: 0.03, level: 0.1},
			layers: [
				tick(3400, {decay: 0.008, peak: 0.4}),
				knock(480, {decay: 0.018, peak: 0.12}),
				tick(2500, {offset: 0.014, decay: 0.008, peak: 0.22}),
			],
		},
		/** Open, then shut. */
		shutter: {
			gain: 1.2,
			vary: {pitch: 0.015, level: 0.08},
			layers: [
				blades(0, 1, 0.85),
				blades(0.062, 0.86, 1),
				thud(170, {offset: 0.064, decay: 0.05, peak: 0.25, from: 'strong'}),
			],
		},
		/** Winding the film on, until it stops. */
		wind: {
			gain: 1,
			vary: {pitch: 0.03, level: 0.08, time: 0.06},
			layers: [
				teeth,
				knock(230, {offset: 0.285, decay: 0.045, peak: 0.2}),
				tick(2100, {offset: 0.285, decay: 0.012, peak: 0.4}),
			],
		},
	},
});

type Sound = 'dial' | 'shutter' | 'wind' | 'success' | 'warning' | 'error';

export function sound(name: Sound, options?: PlayOptions) {
	setTheme(camera);
	play(name, options);
}
