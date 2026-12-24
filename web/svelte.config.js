import adapter from '@sveltejs/adapter-node';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	preprocess: vitePreprocess(),
	compilerOptions: {
		runes: ({ filename }) =>
			filename.split(/[/\\]/).includes('node_modules') ? undefined : true
	},
	kit: {
		adapter: adapter(),
		prerender: {
			handleMissingId: 'ignore',
			handleHttpError: 'warn',
			handleUnseenRoutes: 'ignore',
			entries: [
				'*',
				'/robots.txt',
				'/signin',
				'/signup',
				'/support',
				'/cart',
				'/category/1',
				'/category/2',
				'/category/3',
				'/category/4',
				'/category/5',
				'/category/6',
				'/category/7',
				'/category/8'
			]
		}
	}
};

export default config;
