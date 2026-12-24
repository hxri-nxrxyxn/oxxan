<script lang="ts">
	import ShopCatalog from '$lib/components/ShopCatalog.svelte';

	const websiteJsonLd = JSON.stringify({
		'@context': 'https://schema.org',
		'@type': 'WebSite',
		name: 'Oxxan Sports',
		url: 'https://oxxansports.com',
		potentialAction: {
			'@type': 'SearchAction',
			target: 'https://oxxansports.com/?q={search_term_string}',
			'query-input': 'required name=search_term_string'
		}
	});
</script>

<svelte:head>
	<title>Oxxan Sports - Performance Footwear for Running, Training & Everyday</title>
	<meta
		name="description"
		content="Discover Oxxan Sports performance footwear. Shop running shoes, training sneakers, casual trainers, formal shoes, sandals, boots, and kids' footwear built for comfort and speed."
	/>
	<link rel="canonical" href="https://oxxansports.com" />
	
	<!-- Open Graph / Facebook -->
	<meta property="og:type" content="website" />
	<meta property="og:url" content="https://oxxansports.com/" />
	<meta property="og:title" content="Oxxan Sports - Performance Footwear for Running, Training & Everyday" />
	<meta
		property="og:description"
		content="Discover Oxxan Sports performance footwear. Shop running shoes, training sneakers, casual trainers, formal shoes, sandals, boots, and kids' footwear."
	/>
	<meta property="og:image" content="https://oxxansports.com/assets/types/banner-1.webp" />

	<!-- Twitter -->
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:url" content="https://oxxansports.com/" />
	<meta name="twitter:title" content="Oxxan Sports - Performance Footwear" />
	<meta
		name="twitter:description"
		content="Discover Oxxan Sports performance footwear. Shop running shoes, training sneakers, casual trainers, formal shoes, sandals, boots, and kids' footwear."
	/>
	<meta name="twitter:image" content="https://oxxansports.com/assets/types/banner-1.webp" />

	{@html `<script type="application/ld+json">${websiteJsonLd}</script>`}
</svelte:head>


<h1 class="sr-only">Oxxan Sports - Performance Running, Training & Everyday Footwear</h1>
<style>
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
		border-width: 0;
	}
</style>
<ShopCatalog categoryId="1" />
