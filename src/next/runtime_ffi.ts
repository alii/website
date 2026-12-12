import type {NextApiResponse} from 'next';

export const setStatus = (response: NextApiResponse, status: number) =>
	void response.status(status);
export const setHeader = (response: NextApiResponse, name: string, value: string) =>
	void response.setHeader(name, value);
/** Keeps any header that's already there, because each cookie needs its own `Set-Cookie`. */
export const appendHeader = (response: NextApiResponse, name: string, value: string) =>
	void response.appendHeader(name, value);
export const end = (response: NextApiResponse, body: string) => void response.end(body);
export const sendRedirect = (response: NextApiResponse, status: number, to: string) =>
	void response.redirect(status, to);
export const webResponse = (status: number, headers: [string, string][], body: string) =>
	new Response(body, {status, headers: Object.fromEntries(headers)});
export const thrownMessage = (error: unknown) =>
	error instanceof Error ? error.message : String(error);
