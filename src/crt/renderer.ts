import {drawDirt} from './dirt';
import * as shaders from './shaders';

interface Target {
	texture: WebGLTexture;
	framebuffer: WebGLFramebuffer;
	width: number;
	height: number;
}

type Uniform = number | readonly number[] | WebGLTexture;

/** How many screen pixels wide each pixel of the page is. */
const pagePixel = () => Math.max(1, devicePixelRatio / 1.5);

export function createRenderer(canvas: HTMLCanvasElement) {
	const gl = canvas.getContext('webgl2', {
		alpha: false,
		antialias: false,
		depth: false,
		powerPreference: 'low-power',
	});

	if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null;

	const programs: WebGLProgram[] = [];

	function program(fragment: string) {
		const p = gl!.createProgram();
		for (const [type, source] of [
			[gl!.VERTEX_SHADER, shaders.vertex],
			[gl!.FRAGMENT_SHADER, fragment],
		] as const) {
			const shader = gl!.createShader(type)!;
			gl!.shaderSource(shader, source);
			gl!.compileShader(shader);
			gl!.attachShader(p, shader);
		}
		gl!.linkProgram(p);
		programs.push(p);

		const locations = new Map<string, WebGLUniformLocation | null>();
		const find = (name: string) => {
			if (!locations.has(name)) locations.set(name, gl!.getUniformLocation(p, name));
			return locations.get(name)!;
		};

		return (target: Target | null, uniforms: Record<string, Uniform>) => {
			gl!.useProgram(p);
			gl!.bindFramebuffer(gl!.FRAMEBUFFER, target?.framebuffer ?? null);
			// Every pass covers everything, so don't waste time loading what was there
			gl!.invalidateFramebuffer(gl!.FRAMEBUFFER, [target ? gl!.COLOR_ATTACHMENT0 : gl!.COLOR]);
			gl!.viewport(0, 0, target?.width ?? canvas.width, target?.height ?? canvas.height);

			let unit = 0;
			for (const [name, value] of Object.entries(uniforms)) {
				if (value instanceof WebGLTexture) {
					gl!.activeTexture(gl!.TEXTURE0 + unit);
					gl!.bindTexture(gl!.TEXTURE_2D, value);
					gl!.uniform1i(find(name), unit++);
				} else if (typeof value === 'number') {
					if (name === 'dotSize') gl!.uniform1i(find(name), value);
					else gl!.uniform1f(find(name), value);
				} else if (value.length === 2) {
					gl!.uniform2f(find(name), value[0]!, value[1]!);
				} else {
					gl!.uniform3f(find(name), value[0]!, value[1]!, value[2]!);
				}
			}

			gl!.drawArrays(gl!.TRIANGLES, 0, 3);
		};
	}

	function texture() {
		const t = gl!.createTexture();
		gl!.activeTexture(gl!.TEXTURE0);
		gl!.bindTexture(gl!.TEXTURE_2D, t);
		gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
		gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR);
		gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
		gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
		return t;
	}

	function target(width: number, height: number, format: GLenum): Target {
		const t = texture();
		gl!.texStorage2D(gl!.TEXTURE_2D, 1, format, width, height);
		const framebuffer = gl!.createFramebuffer();
		gl!.bindFramebuffer(gl!.FRAMEBUFFER, framebuffer);
		gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT0, gl!.TEXTURE_2D, t, 0);
		return {texture: t, framebuffer, width, height};
	}

	const lens = program(shaders.lens);
	const tint = program(shaders.tint);
	const glass = program(shaders.glass);
	const memory = program(shaders.memory);
	const downsample = program(shaders.downsample);
	const blur = program(shaders.blur);
	const bloom = program(shaders.bloom);
	const tube = program(shaders.tube);

	// Asking any sooner would make the browser compile them one at a time
	for (const p of programs) {
		if (gl.getProgramParameter(p, gl.LINK_STATUS)) continue;
		const logs = gl.getAttachedShaders(p)?.map(shader => gl.getShaderInfoLog(shader));
		throw new Error(logs?.join('\n') || 'shader failed to link');
	}

	/**
	 * The glass is coated in red, green and blue dots. Every other row is shifted
	 * along by half, so they pack together instead of lining up into stripes. This
	 * makes one tile of them, at half brightness so the bright ones fit.
	 */
	function makeDots(size: number) {
		const pitch = size / 2;
		const data = new Uint8Array(size * size * 4);
		for (let y = 0; y < size; y++) {
			const row = (y + 0.5) / pitch;
			const shift = y < pitch ? 0 : 0.5;
			for (let x = 0; x < size; x++) {
				for (let gun = 0; gun < 3; gun++) {
					const across = Math.cos(2 * Math.PI * ((x + 0.5) / size + shift - gun / 3));
					const down = Math.cos(2 * Math.PI * row);
					data[(y * size + x) * 4 + gun] = 127.5 * (1 + 0.4 * across) * (1 - 0.16 * down);
				}
			}
		}

		const t = texture();
		gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.NEAREST);
		gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.NEAREST);
		gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA8, size, size, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, data);
		return t;
	}

	function allocate() {
		const {width, height} = canvas;
		const dpr = devicePixelRatio;
		const at = (n: number): [number, number] => [
			Math.max(1, Math.ceil(width / n)),
			Math.max(1, Math.ceil(height / n)),
		];
		const pair = (n: number, format: GLenum): [Target, Target] => [
			target(...at(n), format),
			target(...at(n), format),
		];

		const dotSize = 2 * Math.max(2, Math.floor(2 * dpr));
		const made = {
			dotSize,
			dots: makeDots(dotSize),
			lens: target(...at(8), gl!.RGBA16F),
			tint: target(...at(8), gl!.RGBA8),
			glass: target(width, height, gl!.RGBA8),
			// Deliberately fewer pixels than a sharp screen has
			page: target(...at(pagePixel()), gl!.RGBA8),
			memory: pair(2, gl!.RGBA16F),
			glow: pair(4, gl!.R11F_G11F_B10F),
			haze: pair(16, gl!.R11F_G11F_B10F),
			bloom: target(...at(4), gl!.RGBA16F),
		};

		const dirt = texture();
		gl!.texImage2D(
			gl!.TEXTURE_2D,
			0,
			gl!.RGBA8,
			gl!.RGBA,
			gl!.UNSIGNED_BYTE,
			drawDirt(width, height, dpr),
		);

		const tubeShape = {size: [width, height], dpr} as const;
		lens(made.lens, tubeShape);
		tint(made.tint, tubeShape);
		glass(made.glass, {dirt, size: [width, height], dpr});
		gl!.deleteTexture(dirt);

		return made;
	}

	let buffers = allocate();
	let unburnt = 0;
	let changed = true;
	let paper: readonly number[] = [0, 0, 0];

	function soften(
		source: WebGLTexture,
		from: number,
		[a, b]: readonly [Target, Target],
		decode: boolean,
	) {
		downsample(a, {
			source,
			texel: [1 / (a.width * from), 1 / (a.height * from)],
			decode: decode ? 1 : 0,
		});
		blur(b, {source: a.texture, direction: [1 / a.width, 0]});
		blur(a, {source: b.texture, direction: [0, 1 / a.height]});
	}

	return {
		resize(width: number, height: number) {
			canvas.width = width;
			canvas.height = height;

			const {dots, lens, tint, glass, page, memory, glow, haze, bloom} = buffers;
			gl.deleteTexture(dots);
			for (const t of [lens, tint, glass, page, ...memory, ...glow, ...haze, bloom]) {
				gl.deleteTexture(t.texture);
				gl.deleteFramebuffer(t.framebuffer);
			}
			buffers = allocate();
		},

		/** Sets the page's background colour, as red, green and blue from 0 to 1. */
		setPaper(colour: readonly number[]) {
			paper = colour;
		},

		/** Copies the live page into a texture. Only works inside a canvas paint event. */
		capture(element: Element) {
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, buffers.page.texture);
			gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, element, {
				width: buffers.page.width,
				height: buffers.page.height,
			});
			changed = true;
		},

		/**
		 * `elapsed` is milliseconds since the last draw.
		 * `trails` is whether moving things leave a trail.
		 */
		draw(elapsed: number, trails: boolean) {
			// Burn-in is so slow that one frame's worth would round down to nothing,
			// so it's saved up and done in bigger steps
			unburnt += elapsed;
			const burning = unburnt > 60 ? unburnt : 0;
			unburnt -= burning;

			const [next, previous] = buffers.memory;
			memory(next, {
				page: buffers.page.texture,
				previous: previous.texture,
				paper,
				charge: trails ? 1 - Math.exp(-elapsed / 22) : 1,
				decay: trails ? elapsed / 110 : 1e6,
				burn: 1 - Math.exp(-burning / 7000),
				heal: 1 - Math.exp(-burning / 3500),
			});
			buffers.memory = [previous, next];

			// The glow only depends on the page
			if (changed) {
				changed = false;
				soften(buffers.page.texture, 4, buffers.glow, true);
				soften(buffers.glow[0].texture, 4, buffers.haze, false);
				bloom(buffers.bloom, {
					glow: buffers.glow[0].texture,
					haze: buffers.haze[0].texture,
				});
			}

			tube(null, {
				page: buffers.page.texture,
				remembered: next.texture,
				bright: buffers.bloom.texture,
				lensMap: buffers.lens.texture,
				tintMap: buffers.tint.texture,
				glassMap: buffers.glass.texture,
				dots: buffers.dots,
				dotSize: buffers.dotSize,
				pixel: [1 / canvas.width, 1 / canvas.height],
				near: pagePixel(),
				paper,
				day: paper[1]! > 0.5 ? 1 : 0,
			});
		},

		destroy() {
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		},
	};
}
