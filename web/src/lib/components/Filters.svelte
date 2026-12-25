<script lang="ts">
	import Field from '$lib/components/Field.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { getCategories, isActiveCategory } from '$lib/data';
	import type { Category } from '$lib/types';
	import { goto } from '$app/navigation';

	interface Props {
		searchQuery?: string;
		sortBy?: string;
		minPrice?: string;
		maxPrice?: string;
		categorySlug?: string;
		categories?: Category[];
		onApply: (filters: {
			searchQuery: string;
			sortBy: string;
			minPrice: string;
			maxPrice: string;
		}) => void;
	}

	let {
		searchQuery = '',
		sortBy = 'featured',
		minPrice = '',
		maxPrice = '',
		categorySlug = '',
		categories: providedCategories,
		onApply
	}: Props = $props();

	let localSearchQuery = $derived(searchQuery);
	// svelte-ignore state_referenced_locally
	let localSortBy = $state(sortBy);
	// svelte-ignore state_referenced_locally
	let localMinPrice = $state(minPrice);
	// svelte-ignore state_referenced_locally
	let localMaxPrice = $state(maxPrice);
	let fetchedCategories = $state<Category[]>([]);
	let showFilters = $state(false);

	let allCategories = $derived(
		providedCategories && providedCategories.length > 0 ? providedCategories : fetchedCategories
	);

	// Only show tiles that are actually assigned to categories (skip empty default slots)
	let activeCategories = $derived(
		allCategories.filter(isActiveCategory).slice(0, 18)
	);

	$effect(() => {
		if (!providedCategories || providedCategories.length === 0) {
			getCategories().then((res) => {
				fetchedCategories = res;
			});
		}
	});

	function handleApply() {
		onApply({
			searchQuery: localSearchQuery,
			sortBy: localSortBy,
			minPrice: localMinPrice,
			maxPrice: localMaxPrice
		});
	}

	function handleCategoryChange(e: Event) {
		const newSlug = (e.target as HTMLSelectElement).value;
		goto(`/category/${newSlug}`, { noScroll: true, keepFocus: true });
	}
</script>

<div class="shop__filters">
	<button class="btn btn--secondary filters__toggle" onclick={() => (showFilters = !showFilters)} aria-expanded={showFilters}>
		<Icon src="/assets/stroke-3px-24px/funnel.svg" size="12px" label="funnel" />
		{showFilters ? 'HIDE FILTERS' : 'SHOW FILTERS'}
	</button>
	<div class="shop__filters-fields" class:open={showFilters}>
		<Field label="CATEGORY" icon="/assets/stroke-2px-24px/search.svg">
		<select
			aria-label="Select category"
			autocomplete="off"
			value={categorySlug}
			onchange={handleCategoryChange}
		>
			{#each activeCategories as category (category.id)}
				<option value={category.slug}>{category.name.toLowerCase()}</option>
			{/each}
		</select>
	</Field>

	<Field label="SEARCH" icon="/assets/stroke-2px-24px/search.svg">
		<input
			type="text"
			placeholder="Search for shoes..."
			aria-label="Search products"
			autocomplete="off"
			bind:value={localSearchQuery}
		/>
	</Field>

	<Field label="SORT BY" icon="/assets/stroke-2px-24px/sort.svg">
		<select
			aria-label="Sort products by"
			autocomplete="off"
			bind:value={localSortBy}
		>
			<option value="featured">Featured</option>
			<option value="price-low">Price: Low to High</option>
			<option value="price-high">Price: High to Low</option>
			<option value="rating">Highest Rated</option>
			<option value="name">Name (A-Z)</option>
		</select>
	</Field>

	<Field label="PRICE" icon="/assets/stroke-2px-24px/rupee.svg" inline={true}>
		<input
			type="number"
			placeholder="Min"
			aria-label="Minimum price"
			autocomplete="off"
			bind:value={localMinPrice}
		/>
		<p>TO</p>
		<input
			type="number"
			placeholder="Max"
			aria-label="Maximum price"
			autocomplete="off"
			bind:value={localMaxPrice}
		/>
	</Field>
	
	<button class="btn btn--primary" onclick={handleApply}>UPDATE</button>
	</div>
</div>

<style>
	.shop__filters {
		width: 100%;
	}

	.shop__filters-fields {
		width: 100%;
		padding: var(--spacing-lg);
		background-color: var(--color-surface);
	}

	.shop__filters select {
		text-transform: capitalize;
	}

	.shop__filters :global(.btn) {
		width: 100%;
	}

	.filters__toggle {
		display: none;
	}

	@media (max-width: 768px) {
		.filters__toggle {
			display: flex;
			margin-bottom: var(--spacing-lg);
		}

		.shop__filters-fields {
			display: none;
		}

		.shop__filters-fields.open {
			display: block;
		}
	}
</style>
