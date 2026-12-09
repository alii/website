import {drawDirt} from './dirt';
import * as shaders from './shaders';

interface Target {
	texture: WebGLTexture;
	framebuffer: WebGLFramebuffer;
	width: number;
	height: number;
}

type Uniform = number | readonly number[] | WebGLTexture;

export function createRenderer(canvas: HTMLCanvasElement, curve: readonly [number, number]) {
	const gl = canvas.getContext('webgl2', {
		alpha: false,
		antialias: false,
		depth: false,
		powerPreference: 'low-power',
	});

	if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null;

	function program(fragment: string) {
		const p = gl!.createProgram();
		for (const [type, source] of [
			[gl!.VERTEX_SHADER, shaders.vertex],
			[gl!.FRAGMENT_SHADER, fragment],
		] as const) {
			const shader = gl!.createShader(type)!;
			gl!.shaderSource(shader, source);
			gl!.compileShader(shader);
			if (!gl!.getShaderParameter(shader, gl!.COMPILE_STATUS)) {
				throw new Error(gl!.getShaderInfoLog(shader) ?? 'shader failed to compile');
			}
			gl!.attachShader(p, shader);
		}
		gl!.linkProgram(p);

		const locations = new Map<string, WebGLUniformLocation | null>();
		const find = (name: string) => {
			if (!locations.has(name)) locations.set(name, gl!.getUniformLocation(p, name));
			return locations.get(name)!;
		};

		return (target: Target | null, uniforms: Record<string, Uniform>) => {
			gl!.useProgram(p);
			gl!.bindFramebuffer(gl!.FRAMEBUFFER, target?.framebuffer ?? null);
			gl!.viewport(0, 0, target?.width ?? canvas.width, target?.height ?? canvas.height);

			let unit = 0;
			for (const [name, value] of Object.entries(uniforms)) {
				if (value instanceof WebGLTexture) {
					gl!.activeTexture(gl!.TEXTURE0 + unit);
					gl!.bindTexture(gl!.TEXTURE_2D, value);
					gl!.uniform1i(find(name), unit++);
				} else if (typeof value === 'number') {
					gl!.uniform1f(find(name), value);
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

	const phosphor = program(shaders.phosphor);
	const downsample = program(shaders.downsample);
	const blur = program(shaders.blur);
	const tube = program(shaders.tube);

	function allocate() {
		const {width, height} = canvas;
		const at = (n: number): [number, number] => [
			Math.max(1, Math.ceil(width / n)),
			Math.max(1, Math.ceil(height / n)),
		];

		const dirt = texture();
		gl!.texImage2D(
			gl!.TEXTURE_2D,
			0,
			gl!.RGBA8,
			gl!.RGBA,
			gl!.UNSIGNED_BYTE,
			drawDirt(width, height, devicePixelRatio),
		);

		return {
			dirt,
			page: target(width, height, gl!.RGBA8),
			lit: [target(width, height, gl!.RGBA8), target(width, height, gl!.RGBA8)] as [Target, Target],
			glow: [target(...at(4), gl!.RGBA16F), target(...at(4), gl!.RGBA16F)] as const,
			haze: [target(...at(16), gl!.RGBA16F), target(...at(16), gl!.RGBA16F)] as const,
		};
	}

	let buffers = allocate();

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

			gl.deleteTexture(buffers.dirt);
			for (const t of [buffers.page, ...buffers.lit, ...buffers.glow, ...buffers.haze]) {
				gl.deleteTexture(t.texture);
				gl.deleteFramebuffer(t.framebuffer);
			}
			buffers = allocate();
		},

		/** Copies the live page into a texture. Only works inside a canvas paint event. */
		capture(element: Element) {
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, buffers.page.texture);
			gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, element, {
				width: canvas.width,
				height: canvas.height,
			});
		},

		/** `elapsed` is milliseconds since the last draw, `power` is 0 (off) to 1 (on). */
		draw(time: number, elapsed: number, power: number, motion: boolean) {
			const [now, before] = buffers.lit;
			const fade = (ms: number) => (motion ? Math.exp(-elapsed / ms) : 0);

			phosphor(now, {
				page: buffers.page.texture,
				previous: before.texture,
				decay: [fade(48), fade(44), fade(32)],
			});
			buffers.lit = [before, now];

			soften(now.texture, 4, buffers.glow, true);
			soften(buffers.glow[0].texture, 4, buffers.haze, false);

			tube(null, {
				page: now.texture,
				glow: buffers.glow[0].texture,
				haze: buffers.haze[0].texture,
				dirt: buffers.dirt,
				size: [canvas.width, canvas.height],
				curve,
				dpr: devicePixelRatio,
				time: (time / 1000) % 1000,
				power,
				motion: motion ? 1 : 0,
			});
		},

		destroy() {
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		},
	};
}
