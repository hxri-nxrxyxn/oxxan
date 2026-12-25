<script lang="ts">
	import Field from '$lib/components/Field.svelte';
	import SimilarProducts from '$lib/components/SimilarProducts.svelte';
	import { toast } from '$lib/toast.svelte';

	let name = $state('');
	let email = $state('');
	let message = $state('');

	function handleSend() {
		if (name && email && message) {
			toast.show('Thank you! We have received your message and will get back to you shortly.');
			name = '';
			email = '';
			message = '';
		}
	}
</script>

<svelte:head>
	<title>Customer Support | Oxxan Sports</title>
	<link rel="canonical" href="https://oxxansports.com/support" />
	<meta name="description" content="Get in touch with Oxxan Sports customer support." />
</svelte:head>

<main class="support">
	<!-- <div class="support__image">
		<img src="/assets/others/support.webp" alt="family">
	</div> -->	
	<div class="support__text">
		<h1>Contact Us</h1>
		<p>Whether you need help finding the right size, have a question about caring for your footwear, or want to check on a recent order, our dedicated support team is here to help. Let us help you find your perfect fit.</p>
		
		<div class="support__rows">
			<div class="support__row">
				<div class="support__column">
					<h3>WhatsApp</h3>
					<p>+91 8943725330</p>
					<p class="support__small-text">Renil Poyyara · Mon - Sat, 10 AM to 7 PM</p>
				</div>
				<div class="support__column">
					<h3>Customer Support</h3>
					<p>support@oxxansports.com</p>
					<p class="support__small-text">Expect a reply within 24 hours</p>
				</div>
			</div>
			<div class="support__row">
				<div class="support__column">
					<h3>General Enquiry</h3>
					<p>enquiry@oxxansports.com</p>
				</div>
				<div class="support__column">
					<h3>Website</h3>
					<p>oxxansports.com</p>
				</div>
			</div>
		</div>
	</div>
</main>

<SimilarProducts />

<style>
	.support {
		display: flex;
		gap: var(--spacing-xl);
	}

	/* .support__image {
		width: 40%;
	}

	.support__image img {
		width: 100%;
		height: 100%;
		object-fit: contain;
	} */

	.support__text {
		width: 40%;
	}

	.support__text h1 {
		color: var(--color-primary);
	}
	

	.support__text > p {
		margin: var(--spacing-md) 0;
		color: var(--color-secondary);
		line-height: 1.6;
	}

	.support__rows {
		margin-top: calc(1 * var(--spacing-xl));
	}

	.support__row {
        margin-bottom: var(--spacing-xl);
		display: flex;
	}

	.support__column {
		width: 50%;
	}

	.support__row h3 {
		color: var(--color-primary);
		margin-bottom: calc(var(--spacing-sm) / 1);
	}

	.support__row p {
		color: var(--color-secondary);
	}
	
	.support__row:not(:first-child) {
		margin-top: var(--spacing-lg);
	}

	@media (max-width: 900px) {
		.support {
			flex-direction: column;
			gap: var(--spacing-lg);
		}

		/* .support__image, */
		.support__text {
			width: 100%;
		}
	}

	@media (max-width: 768px) {
		.support__row {
			flex-direction: column;
			margin-bottom: var(--spacing-lg);
		}

		.support__column {
			width: 100%;
			margin-bottom: var(--spacing-lg);
		}

		.support__column:last-child {
			margin-bottom: 0;
		}
	}
</style>
