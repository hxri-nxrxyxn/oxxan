import { error } from '@sveltejs/kit';
import { getCategories, getProduct, getProducts, isActiveCategory } from '$lib/data';
import type { PageLoad } from './$types';

export const prerender = false;

export const load: PageLoad = async ({ params, fetch }) => {
	const [product, categories] = await Promise.all([
		getProduct(params.id, fetch),
		getCategories(fetch)
	]);

	if (!product) {
		error(404, 'Product not found');
	}

	const breadcrumbCategory =
		categories
			.filter(isActiveCategory)
			.find((c) => c.categoryIds?.includes(product.categoryId)) ?? null;

	const NEEDED = 5;
	const similarProductsResponse = await getProducts({ categoryId: product.categoryId, limit: 6 }, fetch);
	let similarProducts = similarProductsResponse.filter((p) => p.id !== product.id);

	// If the category has too few products, fill up from the rest of the catalog
	if (similarProducts.length < NEEDED) {
		const extraResponse = await getProducts({ limit: 20 }, fetch);
		const extras = extraResponse.filter(
			(p) => p.id !== product.id && !similarProducts.some((s) => s.id === p.id)
		);
		similarProducts = [...similarProducts, ...extras];
	}

	return {
		product,
		breadcrumbCategory,
		similarProducts: similarProducts.slice(0, NEEDED)
	};
};
