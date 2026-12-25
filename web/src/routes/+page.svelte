<script lang="ts">
	import type { PageData } from './$types';
	import ShopCatalog from '$lib/components/ShopCatalog.svelte';
	import { absoluteUrl, SITE_URL } from '$lib/config';

	interface Props {
		data: PageData;
	}

	let { data }: Props = $props();

	let ogImage = $derived(
		data.banners.length > 0
			? absoluteUrl(data.banners[0].desktopImage)
			: `${SITE_URL}/og-default.png`
	);

	const websiteJsonLd = JSON.stringify({
		'@context': 'https://schema.org',
		'@type': 'WebSite',
		name: 'Oxxan Sports',
		url: `${SITE_URL}/`,
		potentialAction: {
			'@type': 'SearchAction',
			target: `${SITE_URL}/?q={search_term_string}`,
			'query-input': 'required name=search_term_string'
		}
	});
</script>

<svelte:head>
	<title>Oxxan Sports - Performance Footwear for Running, Training & Everyday</title>
	<meta
		name="description"
		content="Discover Oxxan Sports performance footwear. Shop running shoes, training sneakers, casual trainers, formal shoes, sandals, boots, and kids' footwear in UK sizes 1-12 with pan-India delivery."
	/>
	<link rel="canonical" href="{SITE_URL}/" />

	<!-- Open Graph / Facebook -->
	<meta property="og:type" content="website" />
	<meta property="og:url" content="{SITE_URL}/" />
	<meta property="og:title" content="Oxxan Sports - Performance Footwear for Running, Training & Everyday" />
	<meta
		property="og:description"
		content="Shop running shoes, training sneakers, casual trainers, formal shoes, sandals, boots, and kids' footwear built for comfort and speed."
	/>
	<meta property="og:image" content={ogImage} />

	<!-- Twitter -->
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:url" content="{SITE_URL}/" />
	<meta name="twitter:title" content="Oxxan Sports - Performance Footwear" />
	<meta
		name="twitter:description"
		content="Shop running shoes, training sneakers, casual trainers, formal shoes, sandals, boots, and kids' footwear built for comfort and speed."
	/>
	<meta name="twitter:image" content={ogImage} />

	{@html `<script type="application/ld+json">${websiteJsonLd}</script>`}
</svelte:head>

<ShopCatalog
	categoryId={data.defaultCategoryId}
	initialBanners={data.banners}
	initialCategories={data.categories}
	initialProducts={data.products}
/>
