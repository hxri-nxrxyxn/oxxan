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

	const NOINDEX_PREFIXES = ['/cart', '/orders', '/success', '/signin', '/signup'];
	let isNoindex = $derived(
		NOINDEX_PREFIXES.some(
			(prefix) => page.url.pathname === prefix || page.url.pathname.startsWith(`${prefix}/`)
		)
	);
	let robotsContent = $derived(
		isNoindex
			? 'noindex, nofollow'
			: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
	);

	const jsonLd = JSON.stringify({
		'@context': 'https://schema.org',
		'@type': 'Organization',
		name: 'Oxxan Sports',
		url: 'https://oxxansports.com',
		logo: 'https://oxxansports.com/icon-512.png',
		description:
			'Performance footwear and athletic shoes including running, training, sneakers, casual, formal, sandals, boots, and kids collections.',
		sameAs: [
			'https://www.instagram.com/oxxan_sports/',
			'https://www.facebook.com/profile.php?id=61590803237068',
			'https://www.youtube.com/@oxxansports'
		],
		contactPoint: [
			{
				'@type': 'ContactPoint',
				telephone: '+91-8943725330',
				contactType: 'customer service',
				email: 'support@oxxansports.com',
				areaServed: 'IN',
				availableLanguage: ['English']
			}
		]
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

		const onTick = (time: number) => {
			lenis.raf(time * 1000);
		};

		gsap.ticker.add(onTick);
		gsap.ticker.lagSmoothing(0);

		return () => {
			gsap.ticker.remove(onTick);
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
	<link rel="icon" href="/assets/filled-shapes/logo.svg" type="image/svg+xml" />
	<meta name="robots" content={robotsContent} />
	<meta property="og:site_name" content="Oxxan Sports" />
	<meta property="og:locale" content="en_IN" />
	<meta property="og:type" content="website" />
	<meta name="twitter:card" content="summary_large_image" />

	{@html `<script type="application/ld+json">${jsonLd}</script>`}
</svelte:head>

<Nav />

<div class="page">
	{@render children()}
</div>

<Preloader />

<Toast />

<Footer />
