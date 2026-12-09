function seeded(seed: number) {
	return () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
	};
}

/**
 * Draws the muck on the glass. Each kind gets its own colour channel so the
 * shader can light them differently: red is dust, green is scratches, blue is
 * smudges. The seed and the
 * area are fixed, so it's the same dirt in the same place, whatever the window does.
 */
export function drawDirt(width: number, height: number, dpr: number) {
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;

	const ctx = canvas.getContext('2d');
	if (!ctx) return canvas;

	const random = seeded(1897); // the year Braun built the first one
	const between = (a: number, b: number) => a + (b - a) * random();
	const spanX = 2600 * dpr;
	const spanY = 1600 * dpr;
	const area = 2600 * 1600;

	ctx.fillStyle = '#000';
	ctx.fillRect(0, 0, width, height);
	ctx.globalCompositeOperation = 'lighter';
	ctx.lineCap = 'round';

	// Specks. Most are tiny, a few are not.
	for (let i = 0; i < area / 3200; i++) {
		const x = random() * spanX;
		const y = random() * spanY;
		const r = (0.3 + 1.1 * random() ** 5) * dpr;
		ctx.fillStyle = `rgb(255 0 0 / ${between(0.12, 0.6)})`;
		ctx.beginPath();
		ctx.ellipse(x, y, r, r * between(0.4, 1), random() * Math.PI, 0, Math.PI * 2);
		ctx.fill();
	}

	// Fibres
	for (let i = 0; i < area / 110_000; i++) {
		const x = random() * spanX;
		const y = random() * spanY;
		const bend = () => between(-13, 13) * dpr;
		ctx.strokeStyle = `rgb(255 0 0 / ${between(0.2, 0.5)})`;
		ctx.lineWidth = between(0.4, 0.7) * dpr;
		ctx.beginPath();
		ctx.moveTo(x, y);
		ctx.bezierCurveTo(x + bend(), y + bend(), x + bend(), y + bend(), x + bend(), y + bend());
		ctx.stroke();
	}

	// Scratches, as short faint strokes that fade out at both ends
	for (let i = 0; i < area / 100_000; i++) {
		const x = random() * spanX;
		const y = random() * spanY;
		const angle = between(-0.9, 0.5);
		const length = (25 + 190 * random() ** 3) * dpr;
		const x2 = x + Math.cos(angle) * length;
		const y2 = y + Math.sin(angle) * length;
		const fade = ctx.createLinearGradient(x, y, x2, y2);
		fade.addColorStop(0, 'rgb(0 255 0 / 0)');
		fade.addColorStop(between(0.2, 0.8), `rgb(0 255 0 / ${between(0.15, 0.5)})`);
		fade.addColorStop(1, 'rgb(0 255 0 / 0)');
		ctx.strokeStyle = fade;
		ctx.lineWidth = between(0.35, 0.7) * dpr;
		ctx.beginPath();
		ctx.moveTo(x, y);
		ctx.quadraticCurveTo(
			(x + x2) / 2 + between(-6, 6) * dpr,
			(y + y2) / 2 + between(-6, 6) * dpr,
			x2,
			y2,
		);
		ctx.stroke();
	}

	// Smears left by somebody's sleeve
	for (let i = 0; i < 9; i++) {
		const r = between(60, 190) * dpr;
		ctx.save();
		ctx.translate(random() * spanX, random() * spanY);
		ctx.rotate(between(-0.7, 0.2));
		ctx.scale(1, between(0.2, 0.5));
		const smear = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
		smear.addColorStop(0, `rgb(0 0 255 / ${between(0.2, 0.5)})`);
		smear.addColorStop(1, 'rgb(0 0 255 / 0)');
		ctx.fillStyle = smear;
		ctx.fillRect(-r, -r, r * 2, r * 2);
		ctx.restore();
	}

	return canvas;
}
