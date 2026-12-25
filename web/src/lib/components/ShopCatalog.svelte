<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import Banner from '$lib/components/Banner.svelte';
	import CategoryTiles from '$lib/components/CategoryTiles.svelte';
	import Filters from '$lib/components/Filters.svelte';
	import ProductGrid from '$lib/components/ProductGrid.svelte';
	import { filterProducts, getCategories, getProducts, isActiveCategory } from '$lib/data';
	import type { BannerItem, Category, Product } from '$lib/types';

	interface Props {
		categoryId: string;
		initialBanners?: BannerItem[];
		initialCategories?: Category[];
		initialProducts?: Product[];
	}

	let {
		categoryId,
		initialBanners = [],
		initialCategories = [],
		initialProducts = []
	}: Props = $props();

	let currentRouteParam = $derived(
		page.url.pathname.startsWith('/category/')
			? decodeURIComponent(page.url.pathname.replace('/category/', '').replace(/\/+$/, ''))
			: categoryId
	);

	let urlQuery = $derived(page.url.searchParams.get('q') ?? '');
	let manualSearchQuery = $state<string | null>(null);
	let searchQuery = $derived(manualSearchQuery ?? urlQuery);
	let sortBy = $state('featured');
	let minPrice = $state('');
	let maxPrice = $state('');

	let liveCategories = $state<Category[] | null>(null);
	let categories = $derived(liveCategories ?? initialCategories);

	let liveProducts = $state<Product[] | null>(null);
	let liveProductsKey = $state<string>('');

	// Bumped when the tab regains focus so open tabs pick up admin edits
	let refreshKey = $state(0);

	// Match by readable slug or numeric tile ID; default to the first active tile
	let currentCategory = $derived.by(() => {
		const matched = categories.find(
			(c) => c.slug === currentRouteParam || c.id === currentRouteParam
		);
		if (matched) return matched;
		const firstActive = categories.find(isActiveCategory);
		return firstActive ?? categories[0] ?? { id: '', slug: '', name: 'Footwear', image: '' };
	});

	let initialTileId = $derived.by(() => {
		const matched = initialCategories.find(
			(c) => c.slug === categoryId || c.id === categoryId
		);
		if (matched) return matched.id;
		const firstActive = initialCategories.find(isActiveCategory);
		return firstActive?.id ?? initialCategories[0]?.id ?? '';
	});

	let activeCategoryId = $derived(currentCategory.id);
	let desiredKey = $derived(
		searchQuery.trim() !== '' && !page.url.pathname.startsWith('/category/')
			? `q:${searchQuery.trim()}`
			: `tile:${activeCategoryId}`
	);

	let rawProducts = $derived(
		liveProducts !== null && liveProductsKey === desiredKey
			? liveProducts
			: activeCategoryId === initialTileId && !searchQuery.trim()
				? initialProducts
				: (liveProducts ?? initialProducts)
	);

	// Refresh categories when tab regains focus or if none were SSR-provided
	$effect(() => {
		const tick = refreshKey;
		if (tick === 0 && initialCategories.length > 0) return;
		getCategories().then((res) => {
			if (res.length > 0) {
				liveCategories = res;
			}
		});
	});

	// Fetch products when tile changes, search query is set on home, or tab regains focus
	$effect(() => {
		const tick = refreshKey;
		const key = desiredKey;
		const tileId = activeCategoryId;
		const q = searchQuery.trim();
		const isHomeSearch = q !== '' && !page.url.pathname.startsWith('/category/');

		if (tick === 0 && !isHomeSearch && tileId === initialTileId && initialProducts.length > 0) {
			return;
		}
		if (!isHomeSearch && !tileId) return;

		const queryOpts = isHomeSearch ? { q } : { tileId };
		getProducts(queryOpts).then((res) => {
			if (key === desiredKey) {
				liveProducts = res;
				liveProductsKey = key;
			}
		});
	});

	// Reset manual search override when URL query parameter changes
	$effect(() => {
		void urlQuery;
		manualSearchQuery = null;
	});

	// Re-fetch when the tab becomes visible again, so the storefront always
	// reflects the latest changes made from the admin app.
	onMount(() => {
		const handleVisibility = () => {
			if (document.visibilityState === 'visible') refreshKey++;
		};
		document.addEventListener('visibilitychange', handleVisibility);
		return () => document.removeEventListener('visibilitychange', handleVisibility);
	});

	let filteredProducts = $derived(
		filterProducts(rawProducts, { searchQuery, sortBy, minPrice, maxPrice })
	);

	function handleApplyFilters(filters: {
		searchQuery: string;
		sortBy: string;
		minPrice: string;
		maxPrice: string;
	}) {
		manualSearchQuery = filters.searchQuery;
		sortBy = filters.sortBy;
		minPrice = filters.minPrice;
		maxPrice = filters.maxPrice;
	}
</script>

<header class="catalog-header">
	<Banner {initialBanners} />
	<CategoryTiles
		{categories}
		selectedCategoryId={currentCategory.id}
	/>
</header>

<main>
	<section class="shopping">
		<div class="title-mask">
			<h1>{currentCategory.name}</h1>
		</div>
		<div class="shop">
			<div class="shop__sidebar">
				<Filters
					{searchQuery}
					{sortBy}
					{minPrice}
					{maxPrice}
					categorySlug={currentCategory.slug}
					{categories}
					onApply={handleApplyFilters}
				/>
			</div>
			<div class="shop__main">
				<ProductGrid products={filteredProducts} />
			</div>
		</div>
	</section>
</main>

<style>
	main {
		margin-top: 0;
	}

	.catalog-header {
		margin: 0 var(--spacing-xl);
		margin-top: var(--nav-offset);
	}

	@media (max-width: 900px) {
		.catalog-header {
			margin: 0;
			margin-top: var(--nav-offset);
		}
	}

	@media (max-width: 768px) {
		.catalog-header {
			margin: 0;
			margin-top: calc(1.8 * var(--spacing-xl));
		}
	}

	@media (max-width: 480px) {
		.catalog-header {
			margin: 0;
			margin-top: calc(2.0 * var(--spacing-xl));
		}
	}

	.shopping {
		padding: var(--spacing-xl) 0;
	}

	.title-mask {
		overflow: hidden;
		margin-bottom: var(--spacing-xl);
	}

	.shopping h1 {
		color: var(--color-primary);
	}

	.shop {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
	}

	.shop__sidebar {
		width: 20%;
		position: sticky;
		top: var(--nav-offset);
		align-self: flex-start;
		z-index: 10;
	}

	.shop__main {
		width: 75%;
	}

	@media (max-width: 900px) {
		.shop {
			flex-direction: column;
		}

		.shop__sidebar {
			width: 100%;
			position: static;
			margin-bottom: var(--spacing-xl);
		}

		.shop__main {
			width: 100%;
		}
	}
</style>
