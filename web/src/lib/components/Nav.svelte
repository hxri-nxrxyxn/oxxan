<script lang="ts">
	import { page } from '$app/state';
	import { auth } from '$lib/auth.svelte';
	import { cart } from '$lib/cart.svelte';
	import Icon from '$lib/components/Icon.svelte';
</script>

<nav class="nav">
	<a href="/" class="nav__logo">
		<img src="/assets/filled-shapes/logo.svg" alt="logo" />
		<span class="nav__brand">OXXAN</span>
	</a>
	<div class="nav__links">
		{#if auth.isAuthenticated}
			<a href="/orders" class={['nav__link', page.url.pathname === '/orders' && 'nav__link--active']}>
				<Icon src="/assets/stroke-4px-32px/signin.svg" size="var(--spacing-lg)" label="orders" />
				<span>My Orders</span>
			</a>
		{:else}
			<a href="/signin" class={['nav__link', page.url.pathname === '/signin' && 'nav__link--active']}>
				<Icon src="/assets/stroke-4px-32px/signin.svg" size="var(--spacing-lg)" label="signin" />
				<span>Sign In</span>
			</a>
		{/if}
		<a href="/support" class={['nav__link', page.url.pathname === '/support' && 'nav__link--active']}>
			<Icon src="/assets/stroke-4px-32px/support.svg" size="var(--spacing-lg)" label="support" />
			<span>Support</span>
		</a>
		<a href="/cart" class={['nav__link', page.url.pathname === '/cart' && 'nav__link--active']}>
			<span class="nav__icon-wrap">
				<Icon src="/assets/stroke-4px-32px/cart.svg" size="var(--spacing-lg)" label="cart" />
				{#if cart.count > 0}
					<span class="nav__cart-badge" aria-label="{cart.count} items in cart">
						{cart.count > 99 ? '99+' : cart.count}
					</span>
				{/if}
			</span>
			<span>My Cart</span>
		</a>
	</div>
</nav>

<style>
	.nav {
		position: fixed;
		top: 0;
		left: 0;
		width: 100%;
		display: flex;
		justify-content: space-between;
		padding: var(--spacing-lg) var(--spacing-xl);
		background-color: var(--color-surface);
		z-index: 99;
	}

	.nav__logo {
		display: flex;
		align-items: center;
		gap: var(--spacing-md);
	}

	.nav__logo img {
		height: var(--height-logo);
	}

	.nav__brand {
		font-family: 'Oswald', sans-serif;
		font-weight: 700;
		font-size: var(--height-logo);
		line-height: 0.9;
		letter-spacing: 0.02em;
		text-transform: uppercase;
		color: var(--color-primary);
	}

	.nav__links {
		display: flex;
		gap: calc(var(--spacing-xl) - var(--spacing-lg));
		align-items: center;
	}

	.nav__link {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-sm);
		color: var(--color-secondary);
		font-weight: 500;
		align-items: center;
		text-decoration: none;
		cursor: pointer;
	}

	.nav__link--active {
		color: var(--color-primary);
	}

	.nav__icon-wrap {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
	}

	.nav__cart-badge {
		position: absolute;
		top: -0.35rem;
		right: -0.5rem;
		min-width: 1.2rem;
		height: 1.2rem;
		padding: 0 0.25rem;
		border-radius: 999px;
		background-color: var(--color-primary);
		color: var(--color-surface);
		font-size: 0.7rem;
		font-weight: 700;
		line-height: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		border: 2px solid var(--color-surface);
	}

	@media (max-width: 768px) {
		.nav {
			padding: var(--spacing-md) var(--spacing-lg);
		}

		.nav__logo {
			gap: var(--spacing-sm);
		}

		.nav__link {
			font-size: var(--font-sm);
			gap: 0.25rem;
		}
	}
</style>