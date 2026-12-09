// Every texture here has v = 0 at the top of the page. Only the final pass
// flips, because that is where WebGL's bottom-up screen gets involved.

export const vertex = `#version 300 es
out vec2 v;
void main() {
	v = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
	gl_Position = vec4(v * 2.0 - 1.0, 0.0, 1.0);
}`;

const head = `#version 300 es
precision highp float;
in vec2 v;
out vec4 o;
vec3 toLinear(vec3 c) { return pow(c, vec3(2.2)); }
`;

// Phosphor keeps glowing for a moment after the beam has moved on. Green and
// red fade a little slower than blue, so fast scrolling leaves a warm trail.
export const phosphor = `${head}
uniform sampler2D page, previous;
uniform vec3 decay;
void main() {
	vec3 now = texture(page, v).rgb;
	vec3 old = texture(previous, v).rgb * decay - 1.0 / 255.0;
	o = vec4(max(now, old), 1.0);
}`;

export const downsample = `${head}
uniform sampler2D source;
uniform vec2 texel;
uniform bool decode;
vec3 tap(vec2 d) {
	vec3 c = texture(source, v + d * texel).rgb;
	return decode ? toLinear(c) : c;
}
void main() {
	o = vec4((tap(vec2(-1, -1)) + tap(vec2(1, -1)) + tap(vec2(-1, 1)) + tap(vec2(1, 1))) / 4.0, 1.0);
}`;

export const blur = `${head}
uniform sampler2D source;
uniform vec2 direction;
void main() {
	vec3 sum = vec3(0);
	float total = 0.0;
	for (int i = -6; i <= 6; i++) {
		float w = exp(-float(i * i) / 14.0);
		sum += texture(source, v + float(i) * direction).rgb * w;
		total += w;
	}
	o = vec4(sum / total, 1.0);
}`;

export const tube = `${head}
uniform sampler2D page, glow, haze, dirt;
uniform vec2 size, curve;
uniform float dpr, time, power, motion;

float hash(vec2 p) {
	vec3 q = fract(vec3(p.xyx) * 0.1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}

vec3 phosphors(vec2 uv) {
	// The three guns never line up perfectly, and drift apart near the edges
	vec2 c = uv * 2.0 - 1.0;
	vec2 miss = c * (0.12 + 0.5 * dot(c, c)) * 0.5 * dpr / size;
	return toLinear(vec3(
		texture(page, uv + miss).r,
		texture(page, uv).g,
		texture(page, uv - miss).b
	));
}

// The beam sweeps out rows. Each row is a soft line that gets fatter as it
// gets brighter, so white areas merge and dark areas show gaps.
vec3 beam(vec2 uv) {
	float rows = floor(size.y / max(2.0, floor(1.5 * dpr)));
	float y = uv.y * rows - 0.5;
	float row = floor(y + 0.5);
	vec3 sum = vec3(0);
	for (float i = -1.0; i <= 1.0; i++) {
		// Two looks per row, or thin strokes like the bar of an "e" fall between rows
		vec2 at = vec2(uv.x, (row + i + 0.5) / rows);
		vec2 step = vec2(0.0, 0.25 / rows);
		vec3 c = (phosphors(at - step) + phosphors(at + step)) * 0.5;
		vec3 width = mix(vec3(0.38), vec3(0.5), sqrt(c));
		float d = y - row - i;
		sum += c * exp(-d * d / (2.0 * width * width)) / (width * 2.5066);
	}
	return sum;
}

void main() {
	vec2 screen = vec2(v.x, 1.0 - v.y);
	vec2 c = screen * 2.0 - 1.0;
	c *= 1.0 + curve * c.yx * c.yx;
	vec2 glass = c * 0.5 + 0.5;

	// Switching on: a bright line in the middle opens up into a picture
	vec2 uv = glass;
	float open = mix(0.003, 1.0, smoothstep(0.15, 1.0, power));
	float wide = smoothstep(0.0, 0.25, power);
	uv = (uv - 0.5) / vec2(max(wide, 0.01), open) + 0.5;
	uv.x += motion * (hash(vec2(floor(uv.y * 300.0), floor(time * 30.0))) - 0.5) * 0.12 * dpr / size.x;
	float lit = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);

	vec3 near = texture(glow, uv).rgb * lit;
	vec3 far = texture(haze, clamp(uv, 0.0, 1.0)).rgb * lit;

	// Aperture grille: thin red, green and blue stripes in front of the beam
	float stripe = gl_FragCoord.x / (3.0 * max(1.0, floor(dpr)));
	vec3 grille = 1.0 + 0.2 * cos(6.2832 * (stripe - vec3(0.0, 1.0, 2.0) / 3.0));

	vec3 col = beam(uv) * lit * grille;
	// On a mostly white page the glow would wash out the text, so turn the beam
	// and the glow down, like a real tube running out of current
	float load = smoothstep(0.1, 0.9, dot(far, vec3(0.2, 0.7, 0.1)));
	col = col * mix(0.98, 0.76, load) + (near * 0.16 + far * 0.1) * mix(1.0, 0.15, load);
	col += vec3(1.0, 1.05, 1.1) * (1.0 - smoothstep(0.0, 1.0, power)) * lit * 1.5;

	// Mains hum, flicker and static. All well under a few percent.
	float hum = sin(6.2832 * (uv.y * 0.8 - time * 0.11));
	col *= 1.0 + motion * (0.014 * hum + 0.006 * sin(time * 47.0));
	float grain = hash(gl_FragCoord.xy + motion * floor(fract(time) * 30.0) * 17.0) - 0.5;
	col += grain * (0.004 + 0.03 * col);
	col *= 1.0 - 0.2 * smoothstep(0.3, 2.0, dot(c, c));

	// Room light on the front of the glass, plus whatever the picture spills
	vec2 lamp = (glass - vec2(0.2, 0.06)) * vec2(size.x / size.y, 1.0);
	float room = exp(-dot(lamp, lamp) * 2.6);
	col += vec3(0.8, 0.9, 1.0) * room * 0.0035;

	vec3 d = texture(dirt, glass).rgb; // r: dust, g: scratches, b: smudges
	vec3 light = vec3(0.055, 0.056, 0.06) * (0.55 + 1.3 * room) + far * 0.25 + near * 0.1;
	col = mix(col, light, d.r * 0.6);
	col = mix(col, light * 1.25, d.g * 0.5);
	col = mix(col, col * 0.93 + light * 0.06, d.b);

	// Rounded tube edge, with the case around it catching some of the glow
	vec2 px = abs(c) * size * 0.5 - size * 0.5 + 14.0 * dpr;
	float edge = length(max(px, 0.0)) + min(max(px.x, px.y), 0.0) - 14.0 * dpr;
	float inside = 1.0 - smoothstep(-1.5 * dpr, 0.5 * dpr, edge);
	col *= 1.0 - 0.35 * smoothstep(-16.0 * dpr, 0.0, edge);
	vec3 spill = texture(haze, clamp(glass, 0.02, 0.98)).rgb * power;
	vec3 bezel = vec3(0.006) + spill * 0.12 * exp(-max(edge, 0.0) / (9.0 * dpr));
	col = mix(bezel, col, inside);

	o = vec4(pow(max(col, 0.0), vec3(1.0 / 2.2)), 1.0);
}`;
