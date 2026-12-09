// HTML-in-canvas isn't in TypeScript's DOM types yet.
// https://github.com/WICG/html-in-canvas
interface HTMLCanvasElement {
	onpaint: ((event: Event) => void) | null;
	requestPaint(): void;
	updateElementGeometry(element: Element, options?: {canvasTransform?: DOMMatrixInit}): void;
}

interface WebGL2RenderingContext {
	texElementSubImage2D(
		target: GLenum,
		level: GLint,
		xoffset: GLint,
		yoffset: GLint,
		element: Element,
		config?: {width?: number; height?: number},
	): void;
}

interface Element {
	moveBefore?(node: Node, child: Node | null): void;
}
