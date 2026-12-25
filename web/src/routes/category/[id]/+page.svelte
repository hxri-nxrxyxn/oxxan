<script lang="ts">
	import type { PageData } from './$types';
	import ShopCatalog from '$lib/components/ShopCatalog.svelte';
	import { absoluteUrl, SITE_URL } from '$lib/config';

	interface Props {
		data: PageData;
	}

	let { data }: Props = $props();
	let currentCategory = $derived(data.category);
	let categoryUrl = $derived(`${SITE_URL}/category/${currentCategory.slug}`);
	let ogImage = $derived(
		currentCategory.image
			? absoluteUrl(currentCategory.image)
			: `${SITE_URL}/og-default.png`
	);
	let metaDescription = $derived(
		`Shop ${currentCategory.name} shoes & footwear at Oxxan Sports. Engineered for comfort, grip, and durability in UK sizes 1-12 with pan-India shipping.`
	);

	let collectionJsonLd = $derived(
		JSON.stringify({
			'@context': 'https://schema.org',
			'@type': 'CollectionPage',
			name: `${currentCategory.name} Footwear Collection`,
			url: categoryUrl,
			description: metaDescription,
			image: ogImage,
			breadcrumb: {
				'@type': 'BreadcrumbList',
				itemListElement: [
					{
						'@type': 'ListItem',
						position: 1,
						name: 'Home',
						item: `${SITE_URL}/`
					},
					{
						'@type': 'ListItem',
						position: 2,
						name: currentCategory.name,
						item: categoryUrl
					}
				]
			}
		})
	);
</script>

<svelte:head>
	<title>{currentCategory.name} Shoes & Footwear | Oxxan Sports</title>
	<meta name="description" content={metaDescription} />
	<link rel="canonical" href={categoryUrl} />

	<!-- Open Graph / Facebook -->
	<meta property="og:type" content="website" />
	<meta property="og:url" content={categoryUrl} />
	<meta property="og:title" content="{currentCategory.name} Shoes & Footwear | Oxxan Sports" />
	<meta property="og:description" content={metaDescription} />
	<meta property="og:image" content={ogImage} />

	<!-- Twitter -->
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:url" content={categoryUrl} />
	<meta name="twitter:title" content="{currentCategory.name} Shoes & Footwear | Oxxan Sports" />
	<meta name="twitter:description" content={metaDescription} />
	<meta name="twitter:image" content={ogImage} />

	{@html `<script type="application/ld+json">${collectionJsonLd}</script>`}
</svelte:head>

<ShopCatalog
	categoryId={currentCategory.slug}
	initialBanners={data.banners}
	initialCategories={data.categories}
	initialProducts={data.products}
/>
