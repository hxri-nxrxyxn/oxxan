<script lang="ts">
	import type { PageData } from './$types';
	import ShopCatalog from '$lib/components/ShopCatalog.svelte';
	import { imageUrl } from '$lib/config';

	interface Props {
		data: PageData;
	}

	let { data }: Props = $props();
	let currentCategory = $derived(data.category);

	let collectionJsonLd = $derived(
		JSON.stringify({
			'@context': 'https://schema.org',
			'@type': 'CollectionPage',
			name: `${currentCategory.name} Footwear Collection`,
			url: `https://oxxansports.com/category/${currentCategory.id}`,
			description: `Shop ${currentCategory.name} footwear at Oxxan Sports, engineered for performance, comfort, and everyday style.`,
			breadcrumb: {
				'@type': 'BreadcrumbList',
				itemListElement: [
					{
						'@type': 'ListItem',
						position: 1,
						name: 'Home',
						item: 'https://oxxansports.com'
					},
					{
						'@type': 'ListItem',
						position: 2,
						name: currentCategory.name,
						item: `https://oxxansports.com/category/${currentCategory.id}`
					}
				]
			}
		})
	);
</script>

<svelte:head>
	<title>{currentCategory.name} Shoes & Footwear | Oxxan Sports</title>
	<meta
		name="description"
		content="Shop {currentCategory.name} footwear at Oxxan Sports. Engineered for performance, comfort, and everyday style."
	/>
	<link rel="canonical" href="https://oxxansports.com/category/{currentCategory.id}" />
	
	<!-- Open Graph / Facebook -->
	<meta property="og:type" content="website" />
	<meta property="og:url" content="https://oxxansports.com/category/{currentCategory.id}" />
	<meta property="og:title" content="{currentCategory.name} Shoes & Footwear | Oxxan Sports" />
	<meta
		property="og:description"
		content="Shop {currentCategory.name} footwear at Oxxan Sports. Engineered for performance, comfort, and everyday style."
	/>
	<meta property="og:image" content="{imageUrl(currentCategory.image)}" />

	<!-- Twitter -->
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:url" content="https://oxxansports.com/category/{currentCategory.id}" />
	<meta name="twitter:title" content="{currentCategory.name} Shoes & Footwear | Oxxan Sports" />
	<meta
		name="twitter:description"
		content="Shop {currentCategory.name} footwear at Oxxan Sports. Engineered for performance, comfort, and everyday style."
	/>
	<meta name="twitter:image" content="{imageUrl(currentCategory.image)}" />

	{@html `<script type="application/ld+json">${collectionJsonLd}</script>`}
</svelte:head>

<ShopCatalog categoryId={currentCategory.id} />
