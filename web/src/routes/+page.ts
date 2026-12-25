import { getBanners, getCategories, getProducts, isActiveCategory } from '$lib/data';
import type { PageLoad } from './$types';

export const prerender = false;

export const load: PageLoad = async ({ fetch, url }) => {
	const q = url.searchParams.get('q')?.trim() || '';
	const [banners, categories] = await Promise.all([
		getBanners(fetch),
		getCategories(fetch)
	]);

	const defaultCategory = categories.find(isActiveCategory) ?? categories[0];
	const products = q
		? await getProducts({ q }, fetch)
		: defaultCategory
			? await getProducts({ tileId: defaultCategory.id }, fetch)
			: [];

	return {
		banners,
		categories,
		products,
		defaultCategoryId: defaultCategory?.id ?? ''
	};
};
