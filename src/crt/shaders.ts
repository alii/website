// Every texture here has v = 0 at the top of the page. Only the passes that
// follow the screen flip, because that is where WebGL's bottom-up view gets in.
//
// Frames have to be cheap. Anything about the tube that never changes is worked
// out once per resize by `lens`, `tint` and `glass`, so `tube` just looks it up.
// Colours are squared to get linear light, because pow() is slow.

export const vertex = `#version 300 es
out highp vec2 v;
void main() {
	v = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
	gl_Position = vec4(v * 2.0 - 1.0, 0.0, 1.0);
}`;

const head = `#version 300 es
precision highp float;
in vec2 v;
out vec4 o;
float luma(vec3 c) { return dot(c, vec3(0.3, 0.6, 0.1)); }
`;

const still = `${head}
uniform vec2 size;
uniform float dpr;

float hash(vec2 p) {
	vec3 q = fract(vec3(p.xyx) * 0.1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(hash(i), hash(i + vec2(1, 0)), f.x),
		mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x),
		f.y
	);
}

// Somebody held a magnet to it once
vec2 spotAt(vec2 px) { return (px - size / dpr * vec2(0.63, 0.36)) / 120.0; }
`;

// How far the picture is from where it should be (xy), and how far apart the red
// and blue guns are (zw). Both in fractions of the page.
export const lens = `${still}
void main() {
	vec2 c = v * 2.0 - 1.0;
	vec2 px = v * size / dpr; // CSS pixels

	// Worn deflection coils bow the lines, and the top of each sweep starts late
	vec2 bend = vec2(noise(px / vec2(420.0, 130.0) + 3.0), noise(px / vec2(150.0, 380.0) + 11.0)) - 0.5;
	bend *= 2.6;
	bend.x += (noise(vec2(px.y / 34.0, 1.0)) - 0.5) * 0.5 + 2.2 * exp(-px.y / 30.0);
	vec2 spot = spotAt(px);
	bend += spot * exp(-dot(spot, spot)) * 4.0;

	// The guns drift apart near the edges, and badly so low down on the left
	vec2 corner = (px - size / dpr * vec2(0.36, 0.8)) / 200.0;
	vec2 miss = c * (0.12 + 0.5 * dot(c, c)) * 0.4 + vec2(0.5, -0.2) * exp(-dot(corner, corner));

	o = vec4(bend * dpr / size, miss * dpr / size);
}`;

// Uneven phosphor, the magnet's stain, and darker corners. Halved to fit.
export const tint = `${still}
void main() {
	vec2 c = v * 2.0 - 1.0;
	vec2 px = v * size / dpr;
	vec2 spot = spotAt(px);
	vec3 t = mix(vec3(1.0), vec3(1.1, 0.95, 1.06), exp(-dot(spot, spot)));
	t *= 1.0 + (noise(px / 240.0) - 0.5) * 0.1;
	t *= 1.0 - 0.15 * smoothstep(0.5, 2.0, dot(c, c));
	o = vec4(t * 0.5, 1.0);
}`;

// The front of the glass. Dirt only ever blocks some light and adds some from the
// room, so it boils down to "multiply by alpha, then add rgb" (packed as a root).
export const glass = `${still}
uniform sampler2D dirt; // r: dust, g: scratches, b: smudges
void main() {
	vec3 d = texture(dirt, v).rgb;
	vec2 lamp = (v - vec2(0.2, 0.06)) * vec2(size.x / size.y, 1.0);
	float room = exp(-dot(lamp, lamp) * 2.6);
	vec3 light = vec3(0.07, 0.07, 0.072) * (0.55 + 1.3 * room);

	vec4 a = vec4(vec3(0.8, 0.9, 1.0) * room * 0.0035, 1.0);
	a = mix(a, vec4(light, 0.0), d.r * 0.6);
	a = mix(a, vec4(light * 1.25, 0.0), d.g * 0.5);
	a = mix(a, vec4(a.rgb * 0.93 + light * 0.06, a.a * 0.93), d.b);
	o = vec4(sqrt(a.rgb * 4.0), a.a);
}`;

// What the phosphor remembers. It's about marks on the page, meaning anything
// that isn't the background colour, so it works for light pages and dark ones.
//
// rgb is afterglow. Phosphor takes a moment to charge up, so things that fly past
// leave less behind. Then it fades like 1/t, as the real stuff does: most of it
// goes at once and the last of it hangs around.
//
// Alpha is burn-in: how long each spot has been lit. It takes seconds.
export const memory = `${head}
uniform sampler2D page, previous;
uniform vec3 paper;
uniform float charge, decay, burn, heal;
void main() {
	vec3 now = abs(texture(page, v).rgb - paper);
	vec4 old = texture(previous, v);
	vec3 faded = max(old.rgb / (1.0 + old.rgb * decay) - decay * 0.003, 0.0);
	vec3 charged = old.rgb + (now - old.rgb) * charge;
	float lit = smoothstep(0.05, 0.55, luma(now));
	float age = old.a + (lit - old.a) * (lit > old.a ? burn : heal);
	o = vec4(max(faded, charged), age);
}`;

export const downsample = `${head}
uniform sampler2D source;
uniform vec2 texel;
uniform float decode;
vec3 tap(float x, float y) {
	vec3 c = texture(source, v + vec2(x, y) * texel).rgb;
	return mix(c, c * c, decode);
}
void main() {
	o = vec4((tap(-1.0, -1.0) + tap(1.0, -1.0) + tap(-1.0, 1.0) + tap(1.0, 1.0)) * 0.25, 1.0);
}`;

// 13 pixels wide in 7 reads, by reading between pixels and letting the GPU blend
export const blur = `${head}
uniform sampler2D source;
uniform vec2 direction;
vec3 pair(float at) {
	return texture(source, v + direction * at).rgb + texture(source, v - direction * at).rgb;
}
void main() {
	o = vec4(
		texture(source, v).rgb * 0.15129 + pair(1.4466) * 0.25453 + pair(3.3773) * 0.12779 + pair(5.3118) * 0.04204,
		1.0
	);
}`;

// Adds the tight glow and the wide haze together. Alpha is how bright the area is
// overall: big bright areas, like photos, get held back.
export const bloom = `${head}
uniform sampler2D glow, haze;
void main() {
	vec3 far = texture(haze, v).rgb;
	float fill = smoothstep(0.02, 0.3, luma(far));
	o = vec4((texture(glow, v).rgb * 0.2 + far * 0.08) * mix(1.0, 0.3, fill), fill);
}`;

export const tube = `${head}
uniform sampler2D page, remembered, bright, lensMap, tintMap, glassMap, dots;
uniform vec2 pixel; // the size of one
uniform float near; // how big a pixel of the page is on screen
uniform float day; // 1 for a light page, 0 for a dark one
uniform vec3 paper; // the background colour
uniform int dotSize;

vec3 mark(vec2 uv) { return abs(texture(page, uv).rgb - paper); }

void main() {
	vec2 screen = vec2(v.x, 1.0 - v.y);
	vec4 warp = texture(lensMap, screen);
	// Past the edge of the page the background just carries on
	vec2 uv = clamp(screen + warp.xy, pixel * 0.5, 1.0 - pixel * 0.5);

	vec4 light = texture(bright, uv);
	vec3 src = texture(page, uv).rgb;
	vec3 col = src;
	vec3 ink = abs(src - paper);

	// Most of the screen is blank. Only do the hard parts where there's something
	// close enough to be throwing light on this pixel.
	if (light.g > 0.0009) {
		col.r = texture(page, uv + warp.zw).r;
		col.b = texture(page, uv - warp.zw).b;
	}
	col *= col;

	// The beam lingers where strokes meet, so they're bolder there
	float here = luma(ink);
	float meet = 0.0;
	if (here > 0.1) {
		vec2 r = pixel * near;
		vec3 around = mark(uv + r) + mark(uv - r) + mark(uv + vec2(r.x, -r.y)) + mark(uv + vec2(-r.x, r.y));
		meet = smoothstep(0.24, 0.6, luma(around) * 0.25 / here) * mix(1.0 - light.a, 1.0, day);
	}

	ivec2 cell = ivec2(gl_FragCoord.xy) % dotSize;
	// They're much louder on a light page, so turn them down there
	col *= mix(texelFetch(dots, cell, 0).rgb * 2.0, vec3(1.0), day * 0.6);
	col *= mix(1.15, mix(0.75, 1.0, day), light.a) * (1.0 + mix(0.9, -0.4, day) * meet);

	// Spots lit for a long time go a little cold, and once the page moves on they
	// show up as a faint blue ghost, or a yellow stain on a light page
	vec4 memory = texture(remembered, uv);
	col *= 1.0 + vec3(-0.06, -0.03, 0.04) * memory.a * (1.0 - light.a);
	float ghost = max(memory.a - smoothstep(0.05, 0.55, luma(memory.rgb)), 0.0);
	col += mix(vec3(0.006, 0.008, 0.019), vec3(-0.017, -0.025, -0.055), day) * ghost;

	// Afterglow is whatever the phosphor remembers that isn't there any more. Check
	// the neighbours too, or letters that aren't moving get a fuzzy edge.
	vec3 glowing = memory.rgb - ink;
	if (max(glowing.r, max(glowing.g, glowing.b)) > 0.015) {
		vec2 r = pixel * 1.5 * near;
		vec3 a = max(mark(uv + r), mark(uv - r));
		vec3 b = max(mark(uv + vec2(r.x, -r.y)), mark(uv + vec2(-r.x, r.y)));
		glowing = max(memory.rgb - max(ink, max(a, b)), 0.0);
		// The brightest part is squashed, so it stays readable while you scroll
		glowing *= glowing;
		col += glowing / (1.0 + 5.0 * glowing) * mix(vec3(0.24, 0.18, 0.13), vec3(-0.16, -0.19, -0.22), day);
	}

	// A light page shows tints far more, so it gets less of them
	vec3 tint = texture(tintMap, screen).rgb * 2.0;
	tint = mix(tint, vec3(luma(tint)), day * 0.75);
	col = (max(col, 0.0) + light.rgb * mix(1.0, 0.25, day)) * tint;

	vec4 front = texture(glassMap, screen);
	col = col * front.a + front.rgb * front.rgb * 0.25;

	// Half a step of dither, so the dark gradients don't band
	float dither = fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584)))) - 0.5;
	o = vec4(sqrt(col) + dither / 255.0, 1.0);
}`;
