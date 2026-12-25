<script lang="ts">
	import { onMount } from 'svelte';
	import { getBanners } from '$lib/data';
	import { imageUrl } from '$lib/config';
	import type { BannerItem } from '$lib/types';

	interface Props {
		initialBanners?: BannerItem[];
	}

	let { initialBanners = [] }: Props = $props();
	let fetchedBanners = $state<BannerItem[] | null>(null);
	let currentIndex = $state(0);

	let activeBanners = $derived(fetchedBanners ?? initialBanners);

	function getBannerImage(banner: BannerItem, mobile: boolean): string {
		const raw = mobile && banner.mobileImage ? banner.mobileImage : banner.desktopImage;
		return imageUrl(raw);
	}

	onMount(() => {
		if (activeBanners.length === 0) {
			getBanners().then((items) => {
				if (items && items.length > 0) {
					fetchedBanners = items;
				}
			});
		}

		const interval = setInterval(() => {
			if (activeBanners.length > 1) {
				currentIndex = (currentIndex + 1) % activeBanners.length;
			}
		}, 5000);

		return () => {
			clearInterval(interval);
		};
	});
</script>

<svelte:head>
	{#if activeBanners.length > 0}
		<link rel="preload" as="image" href={getBannerImage(activeBanners[0], false)} media="(min-width: 769px)" fetchpriority="high" />
		<link rel="preload" as="image" href={getBannerImage(activeBanners[0], true)} media="(max-width: 768px)" fetchpriority="high" />
	{/if}
</svelte:head>

<div class="banner-slider">
	{#each activeBanners as banner, index (banner.id)}
		{@const desktopUrl = getBannerImage(banner, false)}
		{@const mobileUrl = banner.mobileImage ? imageUrl(banner.mobileImage) : ''}
		{@const altText = banner.title || `Oxxan Sports performance footwear banner ${index + 1}`}
		{#if banner.linkUrl}
			<a
				href={banner.linkUrl}
				class={['slide', index === currentIndex && 'active']}
				aria-label={altText}
			>
				<picture>
					{#if mobileUrl}
						<source media="(max-width: 768px)" srcset={mobileUrl} />
					{/if}
					<img
						src={desktopUrl}
						alt={altText}
						loading={index === 0 ? 'eager' : 'lazy'}
						fetchpriority={index === 0 ? 'high' : 'auto'}
						decoding={index === 0 ? 'sync' : 'async'}
					/>
				</picture>
			</a>
		{:else}
			<div class={['slide', index === currentIndex && 'active']}>
				<picture>
					{#if mobileUrl}
						<source media="(max-width: 768px)" srcset={mobileUrl} />
					{/if}
					<img
						src={desktopUrl}
						alt={altText}
						loading={index === 0 ? 'eager' : 'lazy'}
						fetchpriority={index === 0 ? 'high' : 'auto'}
						decoding={index === 0 ? 'sync' : 'async'}
					/>
				</picture>
			</div>
		{/if}
	{/each}
</div>

<style>
	.banner-slider {
		position: relative;
		height: 70vh;
		width: 100%;
		overflow: hidden;
		background-color: var(--color-input);
	}

	@media (max-width: 768px) {
		.banner-slider {
			height: 60vh;
		}
	}

	.slide {
		position: absolute;
		inset: 0;
		display: block;
		opacity: 0;
		transform: scale(1.02);
		transition: opacity 0.8s ease-in-out, transform 0.8s ease-in-out;
		pointer-events: none;
		text-decoration: none;
	}

	.slide picture,
	.slide img {
		width: 100%;
		height: 100%;
		display: block;
		object-fit: cover;
		object-position: center;
	}

	.slide.active {
		opacity: 1;
		transform: scale(1);
		pointer-events: auto;
	}
</style>
