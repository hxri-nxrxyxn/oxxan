<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import Lenis from 'lenis';
	import 'lenis/dist/lenis.css';
	import Nav from '$lib/components/Nav.svelte';
	import Footer from '$lib/components/Footer.svelte';
	import Toast from '$lib/components/Toast.svelte';
	import Preloader from '$lib/components/Preloader.svelte';
	import '../app.css';
	import { gsap } from 'gsap';
	import { ScrollTrigger } from 'gsap/dist/ScrollTrigger';

	let { children } = $props();

	let preloaderDone = $state(false);

	const jsonLd = JSON.stringify({
		'@context': 'https://schema.org',
		'@type': 'Organization',
		name: 'Oxxan Sports',
		url: 'https://oxxansports.com',
		logo: 'https://oxxansports.com/assets/filled-shapes/logo.svg',
		description:
			'Performance footwear and athletic shoes including running, training, sneakers, casual, formal, sandals, boots, and kids collections.'
	});

	let lenis: Lenis;

	onMount(() => {
		gsap.registerPlugin(ScrollTrigger);

		lenis = new Lenis({
			duration: 1.2,
			easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
			smoothWheel: true,
			wheelMultiplier: 1.0,
			touchMultiplier: 1.5
		});

		lenis.on('scroll', ScrollTrigger.update);

		gsap.ticker.add((time) => {
			lenis.raf(time * 1000);
		});

		gsap.ticker.lagSmoothing(0);

		return () => {
			gsap.ticker.remove((time) => lenis.raf(time * 1000));
			lenis.destroy();
		};
	});

	afterNavigate(({ type }) => {
		const shouldPreserveScroll = (page.state as any).preserveScroll === true;

		if (type !== 'popstate' && !shouldPreserveScroll) {
			if (lenis) {
				lenis.scrollTo(0, { immediate: true });
			} else {
				window.scrollTo(0, 0);
			}
		}
		
		// Refresh ScrollTrigger calculations after page navigation/layout shifts
		setTimeout(() => {
			ScrollTrigger.refresh();
		}, 100);
	});
</script>

<svelte:head>
	<link rel="icon" href="/assets/filled-shapes/logo.svg" />
	<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />
	<meta property="og:site_name" content="Oxxan Sports" />
	<meta property="og:type" content="website" />
	<meta name="twitter:card" content="summary_large_image" />

	{@html `<script type="application/ld+json">${jsonLd}</script>`}
</svelte:head>

<Nav />

<div class="page" class:page--hidden={!preloaderDone}>
	{@render children()}
</div>

<Preloader onDone={() => (preloaderDone = true)} />

<Toast />

<Footer />

<style>
	.page {
		transition: opacity 0.6s ease;
	}

	.page--hidden {
		opacity: 0;
		visibility: hidden;
		pointer-events: none;
	}
</style>
