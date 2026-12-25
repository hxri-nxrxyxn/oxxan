import { redirect } from '@sveltejs/kit';
import {
	getActualCategories,
	getBanners,
	getCategories,
	getProducts,
	isActiveCategory,
	slugify
} from '$lib/data';
import type { PageLoad } from './$types';

export const prerender = false;

export const load: PageLoad = async ({ params, fetch }) => {
	const rawParam = decodeURIComponent(params.id);
	const [categories, banners] = await Promise.all([
		getCategories(fetch),
		getBanners(fetch)
	]);

	// Match readable slug first
	let category = categories.find((c) => c.slug === rawParam);

	if (!category) {
		// Legacy numeric tile ID -> 301 redirect to readable slug
		const byId = categories.find((c) => c.id === rawParam);
		if (byId) {
			if (byId.slug !== rawParam) {
				redirect(301, `/category/${byId.slug}`);
			}
			category = byId;
		}
	}

	if (!category) {
		// Fallback: check if param matches an actual backend category slug/id
		const actualCats = await getActualCategories(fetch);
		const matchedActual = actualCats.find(
			(ac) => ac.id === rawParam || slugify(ac.name) === rawParam
		);
		if (matchedActual) {
			const matchingTile = categories
				.filter(isActiveCategory)
				.find((t) => t.categoryIds?.includes(matchedActual.id));
			if (matchingTile) {
				redirect(301, `/category/${matchingTile.slug}`);
			}
		}
	}

	if (!category) {
		redirect(307, '/');
	}

	const products = await getProducts({ tileId: category.id }, fetch);

	return {
		category,
		categories,
		banners,
		products
	};
};
