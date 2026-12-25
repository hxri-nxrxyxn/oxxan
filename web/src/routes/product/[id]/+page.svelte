<script lang="ts">
	import { onMount } from 'svelte';
	import type { PageData } from './$types';
	import ProductGrid from '$lib/components/ProductGrid.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { gsap } from 'gsap';
	import { ScrollTrigger } from 'gsap/dist/ScrollTrigger';
	import { toast } from '$lib/toast.svelte';
	import { cart } from '$lib/cart.svelte';
	import { getProduct } from '$lib/data';
	import { absoluteUrl, imageUrl, SITE_URL } from '$lib/config';
	
	interface Props {
		data: PageData;
	}

	let { data }: Props = $props();
	let liveProduct = $state<PageData['product'] | null>(null);
	let product = $derived(liveProduct ?? data.product);
	let similarProducts = $derived(data.similarProducts);
	let breadcrumbCategory = $derived(data.breadcrumbCategory);

	function buildMetaDescription(p: PageData['product']): string {
		const parts = [
			`Buy ${p.title}${p.subtitle ? ` ${p.subtitle}` : ''}${p.color ? ` in ${p.color}` : ''}.`
		];
		if (p.details?.trim()) {
			parts.push(p.details.trim().replace(/\s+/g, ' '));
		} else {
			parts.push('Performance footwear built for comfort, support, and everyday style.');
		}
		parts.push('Shop at Oxxan Sports with pan-India delivery.');
		const combined = parts.join(' ');
		return combined.length > 158 ? `${combined.slice(0, 155).replace(/\s+\S*$/, '')}...` : combined;
	}

	let productUrl = $derived(`${SITE_URL}/product/${product.id}`);
	let metaDescription = $derived(buildMetaDescription(product));
	let absoluteImages = $derived.by(() => {
		const urls = [
			...(product.gallery?.map((g) => g.url) ?? []),
			product.highResImage,
			product.image
		]
			.map((u) => absoluteUrl(u))
			.filter(Boolean);
		return [...new Set(urls)];
	});
	let ogImage = $derived(absoluteImages[0] ?? `${SITE_URL}/og-default.png`);

	$effect(() => {
		const id = data.product.id;
		liveProduct = null;
		getProduct(id).then((fresh) => {
			if (fresh && fresh.id === id) {
				liveProduct = fresh;
			}
		});
	});

	onMount(() => {
		const handleVisibility = () => {
			if (document.visibilityState === 'visible') {
				const id = data.product.id;
				getProduct(id).then((fresh) => {
					if (fresh && fresh.id === id) {
						liveProduct = fresh;
					}
				});
			}
		};
		document.addEventListener('visibilitychange', handleVisibility);
		return () => document.removeEventListener('visibilitychange', handleVisibility);
	});
	
	let productJsonLd = $derived(
		JSON.stringify({
			'@context': 'https://schema.org',
			'@type': 'Product',
			name: product.title,
			sku: product.id,
			...(product.color ? { color: product.color } : {}),
			image: absoluteImages.length > 0 ? absoluteImages : [ogImage],
			description: metaDescription,
			brand: {
				'@type': 'Brand',
				name: 'Oxxan Sports'
			},
			offers: {
				'@type': 'Offer',
				url: productUrl,
				priceCurrency: 'INR',
				price: product.salePrice,
				availability: product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
				itemCondition: 'https://schema.org/NewCondition',
				shippingDetails: {
					'@type': 'OfferShippingDetails',
					shippingRate: {
						'@type': 'MonetaryAmount',
						value: '0',
						currency: 'INR'
					},
					shippingDestination: {
						'@type': 'DefinedRegion',
						addressCountry: 'IN'
					},
					deliveryTime: {
						'@type': 'ShippingDeliveryTime',
						handlingTime: {
							'@type': 'QuantitativeValue',
							minValue: 1,
							maxValue: 2,
							unitCode: 'DAY'
						},
						transitTime: {
							'@type': 'QuantitativeValue',
							minValue: 5,
							maxValue: 7,
							unitCode: 'DAY'
						}
					}
				},
				hasMerchantReturnPolicy: {
					'@type': 'MerchantReturnPolicy',
					applicableCountry: 'IN',
					returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
					merchantReturnDays: 7,
					returnMethod: 'https://schema.org/ReturnByMail',
					returnFees: 'https://schema.org/FreeReturn'
				}
			}
		})
	);

	let breadcrumbJsonLd = $derived(
		JSON.stringify({
			'@context': 'https://schema.org',
			'@type': 'BreadcrumbList',
			itemListElement: [
				{
					'@type': 'ListItem',
					position: 1,
					name: 'Home',
					item: `${SITE_URL}/`
				},
				...(breadcrumbCategory
					? [
							{
								'@type': 'ListItem',
								position: 2,
								name: breadcrumbCategory.name,
								item: `${SITE_URL}/category/${breadcrumbCategory.slug}`
							},
							{
								'@type': 'ListItem',
								position: 3,
								name: product.title,
								item: productUrl
							}
						]
					: [
							{
								'@type': 'ListItem',
								position: 2,
								name: product.title,
								item: productUrl
							}
						])
			]
		})
	);

	let quantity = $state(1);
	let detailsRef = $state<HTMLElement>();
	let similarRef = $state<HTMLElement>();

	let sizes = $derived(product.sizes ?? []);
	let hasSizes = $derived(sizes.length > 0);
	let selectedSize = $state('');
	let selectedSizeStock = $derived(
		hasSizes
			? (sizes.find((s) => s.size === selectedSize)?.stock ?? 0)
			: product.stock
	);

	let outOfStock = $derived(
		hasSizes ? selectedSize !== '' && selectedSizeStock <= 0 : product.stock <= 0
	);
	let canAdd = $derived(
		hasSizes ? selectedSize !== '' && selectedSizeStock > 0 : product.stock > 0
	);
	let displayStock = $derived(hasSizes && selectedSize ? selectedSizeStock : product.stock);

	$effect(() => {
		if (selectedSizeStock > 0 && quantity > selectedSizeStock) {
			quantity = selectedSizeStock;
		}
	});

	let activeImageIndex = $state(0);
	let galleryImages = $derived((product.gallery && product.gallery.length > 0 ? product.gallery : [{url: product.highResImage || product.image, thumb_url: product.image, alt: product.title}]).map(img => ({ ...img, url: imageUrl(img.url), thumb_url: imageUrl(img.thumb_url) })));
	let currentImage = $derived(galleryImages[activeImageIndex]);

	function selectSize(size: string) {
		selectedSize = size;
		quantity = 1;
	}

	function increaseQuantity() {
		if (quantity < selectedSizeStock) {
			quantity += 1;
		}
	}

	function decreaseQuantity() {
		if (quantity > 1) {
			quantity -= 1;
		}
	}

	function addToCart() {
		if (hasSizes && !selectedSize) {
			toast.show(`Please select a size for ${product.title}.`);
			return;
		}
		if (outOfStock) {
			toast.show(`${product.title} is out of stock${selectedSize ? ` in size ${selectedSize}` : ''}.`);
			return;
		}
		const qty = Math.min(quantity, Math.max(selectedSizeStock, 1));
		cart.add(product, qty, selectedSize || undefined, selectedSizeStock);
		toast.show(
			`Added ${qty} ${qty === 1 ? 'pair' : 'pairs'} of ${product.title}${selectedSize ? ` (Size ${selectedSize})` : ''} to your cart.`
		);
	}

	$effect(() => {
		gsap.registerPlugin(ScrollTrigger);
		
		let ctx = gsap.context(() => {
			if (detailsRef) {
				gsap.from(detailsRef.children, {
					scrollTrigger: {
						trigger: detailsRef,
						start: 'top 75%',
						end: 'bottom 25%',
						toggleActions: 'play reverse play reverse'
					},
					y: 30,
					autoAlpha: 0,
					duration: 0.5,
					stagger: 0.05,
					ease: 'power3.out',
					overwrite: 'auto'
				});
			}

			if (similarRef) {
				const header = similarRef.querySelector('h2');

				if (header) {
					gsap.from(header, {
						scrollTrigger: {
							trigger: header,
							start: 'top 85%',
							end: 'bottom 15%',
							toggleActions: 'play reverse play reverse'
						},
						y: 20,
						autoAlpha: 0,
						duration: 0.5,
						ease: 'power3.out',
						overwrite: 'auto'
					});
				}
			}
		});
		
		return () => ctx.revert();
	});
</script>

<svelte:head>
	<title>{product.title}{product.subtitle ? ` - ${product.subtitle}` : ''} | Oxxan Sports</title>
	<meta name="description" content={metaDescription} />
	<link rel="canonical" href={productUrl} />

	<!-- Open Graph / Facebook -->
	<meta property="og:type" content="product" />
	<meta property="og:url" content={productUrl} />
	<meta property="og:title" content="{product.title} | Oxxan Sports" />
	<meta property="og:description" content={metaDescription} />
	<meta property="og:image" content={ogImage} />
	<meta property="product:price:amount" content={product.salePrice.toString()} />
	<meta property="product:price:currency" content="INR" />
	<meta property="product:availability" content={product.stock > 0 ? 'instock' : 'oos'} />

	<!-- Twitter -->
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:url" content={productUrl} />
	<meta name="twitter:title" content="{product.title} | Oxxan Sports" />
	<meta name="twitter:description" content={metaDescription} />
	<meta name="twitter:image" content={ogImage} />

	{@html `<script type="application/ld+json">${productJsonLd}</script>`}
	{@html `<script type="application/ld+json">${breadcrumbJsonLd}</script>`}
</svelte:head>

<main class="product">
	<div class="product__top">
		<div class="product__gallery-container">
			<div class="product__image">
				<img src={currentImage.url} alt={currentImage.alt} />
				<div class="image-counter"> {activeImageIndex + 1} <span>/ {galleryImages.length}</span></div>
			</div>
			
			{#if galleryImages.length > 1}
			<div class="product__thumbnails">
				{#each galleryImages as img, i}
					<button 
						class="product__thumb-btn {i === activeImageIndex ? 'active' : ''}" 
						onclick={() => activeImageIndex = i}
						aria-label="View image {i + 1}"
					>
						<img src={img.thumb_url} alt="Thumbnail {i + 1}" />
					</button>
				{/each}
			</div>
			{/if}
		</div>

		<div class="product__details" bind:this={detailsRef}>
			<div class="product__header">
				<h1>{product.title} <span>{product.subtitle}</span></h1>
			</div>
			
			<div class="listing__info">
				<div class="listing__info-count">
					<Icon src="/assets/stroke-2px-24px/star.svg" />
					{#if outOfStock}
						<h3 class="listing__info-count--out">Stock Out</h3>
					{:else}
						<h3>{displayStock}</h3>
					{/if}
				</div>
				<div class="listing__info-maxprice">
					<p>MRP</p>
					<h3>{product.mrp}</h3>
				</div>
				<div class="listing__info-saleprice">
					<Icon src="/assets/stroke-2px-24px/rupee.svg" />
					<h3>{product.salePrice}</h3>
				</div>
			</div>

			<div class="product__description">
				<p>
					{product.details}
				</p>
				{#if product.color}
					<p class="product__color">Colour: {product.color}</p>
				{/if}
			</div>

			{#if hasSizes}
				<div class="product__sizes">
					<p class="product__sizes-label">SELECT SIZE</p>
					<div class="product__sizes-list">
						{#each sizes as s (s.size)}
							<button
								type="button"
								class="size-btn"
								class:size-btn--selected={selectedSize === s.size}
								disabled={s.stock <= 0}
								aria-pressed={selectedSize === s.size}
								onclick={() => selectSize(s.size)}
							>
								{s.size}
							</button>
						{/each}
					</div>
					{#if selectedSize && selectedSizeStock <= 5 && selectedSizeStock > 0}
						<p class="product__sizes-hint">Only {selectedSizeStock} left in size {selectedSize}</p>
					{:else if selectedSize && selectedSizeStock <= 0}
						<p class="product__sizes-hint">Size {selectedSize} is out of stock</p>
					{/if}
				</div>
			{/if}

			<div class="product__actions">
				<div class="product__quantity">
					<button class="quantity-btn" aria-label="Decrease quantity" onclick={decreaseQuantity} disabled={quantity <= 1}>
						<Icon src="/assets/stroke-3px-24px/minus.svg" size="20px" label="minus" />
					</button>
					<span class="quantity-value">{quantity}</span>
					<button class="quantity-btn" aria-label="Increase quantity" onclick={increaseQuantity} disabled={outOfStock || quantity >= selectedSizeStock}>
						<Icon src="/assets/stroke-3px-24px/plus.svg" size="20px" label="plus" />
					</button>
				</div>

				<button class="btn btn--primary add-to-cart-btn" onclick={addToCart} disabled={!canAdd}>
					<Icon src="/assets/stroke-4px-32px/cart.svg" size="24px" label="cart" />
					{!canAdd ? (outOfStock && selectedSize ? 'OUT OF STOCK' : hasSizes && !selectedSize ? 'SELECT A SIZE' : 'OUT OF STOCK') : 'ADD TO CART'}
				</button>
			</div>
		</div>
	</div>

	<div class="product__similar" bind:this={similarRef}>
		<h2>You May Also Like</h2>
		<ProductGrid products={similarProducts} columns={5} />
	</div>
</main>

<style>
	.product {
		padding-bottom: var(--spacing-xl);
	}

	.product__top {
		display: flex;
		gap: var(--spacing-xl);
	}

	.product__image .image-counter {
		margin-top: var(--spacing-md);
		text-align: center;
		color: var(--color-primary);
		font-weight: 700;
		font-size: var(--font-sm);
		text-transform: uppercase;
	}

	.product__image .image-counter span {
		font-weight: 500;
		color: var(--color-secondary);
	}

	.product__gallery-container, .product__details {
		width: 50%;
	}

	.product__similar {
		margin-top: calc(2 * var(--spacing-xl));
	}

	.product__similar h2 {
		color: var(--color-primary);
		margin-bottom: var(--spacing-lg);
	}

	.product__image {
		background-color: var(--color-input);
		height: 80vh;
	}

	.product__gallery-container {
		position: sticky;
		top: var(--nav-offset);
		display: flex;
		flex-direction: column;
		gap: var(--spacing-sm);
	}

	.product__thumbnails {
		display: flex;
		gap: var(--spacing-sm);
		overflow-x: auto;
		padding-bottom: var(--spacing-sm);
	}

	.product__thumb-btn {
		width: 80px;
		height: 80px;
		border: 2px solid transparent;
		background: var(--color-input);
		cursor: pointer;
		padding: 0;
		flex-shrink: 0;
		transition: border-color 0.2s;
	}

	.product__thumb-btn.active {
		border-color: var(--color-primary);
	}

	.product__thumb-btn img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}

	.product__image img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}

	.product__details {
		padding-top: var(--spacing-lg);
		display: flex;
		flex-direction: column;
		gap: var(--spacing-lg);
	}

	.product__details > * {
		will-change: transform, opacity;
	}

	.product__header h1 {
		color: var(--color-primary);
	}

	.product__header span {
		font-weight: 200;
	}

	.listing__info {
		color: var(--color-secondary);
		display: flex;
		gap: var(--spacing-md);
	}

	.listing__info-count,
	.listing__info-maxprice,
	.listing__info-saleprice {
		display: flex;
		align-items: center;
		gap: calc(0.5 * var(--spacing-sm));
	}

	.listing__info-saleprice {
		color: var(--color-primary);
	}

	.product__description {
		color: var(--color-secondary);
		display: flex;
		flex-direction: column;
		gap: var(--spacing-md);
	}

	.product__description p {
		line-height: 1.6;
	}

	.product__color {
		color: var(--color-primary);
	}

	.product__sizes {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-sm);
	}

	.product__sizes-label {
		color: var(--color-secondary);
		font-weight: 700;
		letter-spacing: 0.08em;
		font-size: var(--font-xs);
	}

	.product__sizes-list {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-sm);
	}

	.size-btn {
		min-width: 3.5rem;
		padding: var(--spacing-sm) var(--spacing-md);
		background-color: var(--color-surface);
		border: 2px solid var(--color-input);
		color: var(--color-primary);
		font-weight: 700;
		font-size: var(--font-md);
		cursor: pointer;
		transition: border-color 0.2s, background-color 0.2s, color 0.2s;
	}

	.size-btn:hover:not(:disabled) {
		border-color: var(--color-primary);
	}

	.size-btn--selected {
		background-color: var(--color-primary);
		border-color: var(--color-primary);
		color: var(--color-surface);
	}

	.size-btn:disabled {
		opacity: 0.35;
		cursor: not-allowed;
	}

	.product__sizes-hint {
		color: var(--color-secondary);
		font-size: var(--font-xs);
	}

	.product__actions {
		display: flex;
		gap: var(--spacing-md);
		margin-top: var(--spacing-md);
	}

	.product__quantity {
		display: flex;
		align-items: center;
		background-color: var(--color-input);
		padding: 0 var(--spacing-sm);
	}

	.quantity-btn {
		background: none;
		border: none;
		color: var(--color-secondary);
		cursor: pointer;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: var(--spacing-sm);
		transition: opacity 0.2s;
	}

	.quantity-btn:disabled {
		opacity: 0.35;
		cursor: not-allowed;
	}

	.quantity-btn:hover:not(:disabled) {
		opacity: 0.7;
	}

	.listing__info-count--out {
		font-size: var(--font-xs);
		text-transform: uppercase;
		letter-spacing: 0.05em;
	}

	.quantity-value {
		min-width: 2ch;
		text-align: center;
		font-weight: 600;
		color: var(--color-primary);
		font-size: var(--font-sm);
	}

	.add-to-cart-btn {
		flex: 1;
	}

	@media (max-width: 900px) {
		.product__top {
			flex-direction: column;
		}

		.product__gallery-container, .product__details {
			width: 100%;
		}

		.product__gallery-container {
			position: static;
		}

		.product__image {
			height: 50vh;
		}
		
		.product__actions {
			flex-direction: column;
		}
		
		.product__quantity {
			justify-content: space-between;
			padding: var(--spacing-sm);
		}
	}
</style>
