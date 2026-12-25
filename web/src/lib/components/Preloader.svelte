<script lang="ts">
	import { onMount } from 'svelte';
	import { gsap } from 'gsap';

	interface Props {
		onDone?: () => void;
	}

	const SESSION_KEY = 'oxxan_preloader_seen';

	let { onDone }: Props = $props();
	let visible = $state(false);
	let overlayRef = $state<HTMLElement>();
	let prevOverflow = '';

	onMount(() => {
		try {
			if (sessionStorage.getItem(SESSION_KEY) === '1') {
				onDone?.();
				return;
			}
			sessionStorage.setItem(SESSION_KEY, '1');
		} catch {
			// sessionStorage unavailable (e.g., restricted privacy mode) — skip cleanly
			onDone?.();
			return;
		}

		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
			onDone?.();
			return;
		}

		visible = true;
		prevOverflow = document.body.style.overflow;
		document.body.style.overflow = 'hidden';

		let mm: gsap.MatchMedia | undefined;

		requestAnimationFrame(() => {
			if (!overlayRef) {
				document.body.style.overflow = prevOverflow;
				visible = false;
				onDone?.();
				return;
			}
			const overlay = overlayRef;

			const finish = () => {
				document.body.style.overflow = prevOverflow;
				visible = false;
				onDone?.();
			};

			mm = gsap.matchMedia();
			mm.add(
				'(prefers-reduced-motion: no-preference)',
				() => {
					const tl = gsap.timeline({
						defaults: { ease: 'power3.out' },
						onComplete: finish
					});

					tl.fromTo(
						'.preloader__logo',
						{ autoAlpha: 0, scale: 0.92 },
						{ autoAlpha: 1, scale: 1, duration: 0.5 }
					)
						.fromTo(
							'.preloader__branding',
							{ autoAlpha: 0, y: 10 },
							{ autoAlpha: 1, y: 0, duration: 0.45 },
							'-=0.3'
						)
						.fromTo(
							'.preloader__line',
							{ scaleX: 0 },
							{ scaleX: 1, duration: 0.55, ease: 'power2.inOut' },
							'-=0.35'
						)
						.to(
							'.preloader__content',
							{ autoAlpha: 0, y: -16, duration: 0.35, ease: 'power2.in' },
							'+=0.6'
						)
						.to(overlay, { autoAlpha: 0, duration: 0.4, ease: 'power2.inOut' }, '<');
				},
				overlay
			);
		});

		return () => {
			mm?.revert();
			document.body.style.overflow = prevOverflow;
		};
	});
</script>

{#if visible}
	<div class="preloader" bind:this={overlayRef} aria-hidden="true">
		<div class="preloader__content">
			<img class="preloader__logo" src="/assets/filled-shapes/logo.svg" alt="" />
			<span class="preloader__branding">OXXAN</span>
			<div class="preloader__line"></div>
		</div>
	</div>
{/if}

<style>
	.preloader {
		position: fixed;
		inset: 0;
		z-index: 999;
		display: flex;
		align-items: center;
		justify-content: center;
		background-color: var(--color-surface);
	}

	.preloader__content {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--spacing-md);
	}

	.preloader__logo {
		height: var(--height-logo);
	}

	.preloader__branding {
		font-family: 'Oswald', sans-serif;
		font-weight: 700;
		font-size: 2.5rem;
		line-height: 1;
		letter-spacing: 0.02em;
		text-transform: uppercase;
		color: var(--color-primary);
	}

	.preloader__line {
		width: 100%;
		height: 2px;
		background-color: var(--color-primary);
		transform-origin: center;
		transform: scaleX(0);
	}
</style>
