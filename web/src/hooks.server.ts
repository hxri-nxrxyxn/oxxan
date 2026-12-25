import type { Handle, HandleFetch } from '@sveltejs/kit';
import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';

const NOINDEX_PREFIXES = ['/cart', '/orders', '/success', '/signin', '/signup'];

export const handle: Handle = async ({ event, resolve }) => {
	const response = await resolve(event);
	const { pathname } = event.url;
	if (
		NOINDEX_PREFIXES.some(
			(prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
		)
	) {
		response.headers.set('X-Robots-Tag', 'noindex, nofollow');
	}
	return response;
};

export const handleFetch: HandleFetch = async ({ request, fetch }) => {
	const url = new URL(request.url);
	if (url.pathname.startsWith('/api')) {
		const backendUrl =
			env.INTERNAL_BACKEND_URL ||
			env.BACKEND_URL ||
			(dev ? 'http://127.0.0.1:3000' : 'https://oxxansports.com');
		const targetUrl = new URL(url.pathname + url.search, backendUrl);
		request = new Request(targetUrl.toString(), request);
	}
	return fetch(request);
};
