<script lang="ts">
	import SimilarProducts from '$lib/components/SimilarProducts.svelte';

	const faqs = [
		{
			question: 'How do I choose the right shoe size?',
			answer:
				'Use your usual shoe size as a starting point. Every product page lists the available UK sizes (1-12) with live stock, so you can pick the size that fits you best. If you are between sizes, we recommend sizing up for running shoes and checking the product description for fit notes.'
		},
		{
			question: 'How should I care for my shoes?',
			answer:
				'Wipe uppers with a soft damp cloth and mild soap, allow them to air dry away from direct heat, and brush out any dirt from the outsole. For mesh and knit shoes, hand washing in cold water helps preserve the shape and breathability.'
		},
		{
			question: 'Can I use my running shoes for the gym?',
			answer:
				'Yes. Our running and training collection is designed for versatile movement, with cushioned midsoles and grippy outsoles. For heavy lifting, we recommend a flat, stable training shoe.'
		},
		{
			question: 'What if an item is out of stock?',
			answer:
				'Product pages show stock per size, so you can see exactly what is available. If your size is sold out, reach out to us on WhatsApp (+91 8943725330) and we will let you know when a restock is planned.'
		}
	];

	const faqJsonLd = JSON.stringify({
		'@context': 'https://schema.org',
		'@type': 'FAQPage',
		mainEntity: faqs.map((item) => ({
			'@type': 'Question',
			name: item.question,
			acceptedAnswer: {
				'@type': 'Answer',
				text: item.answer
			}
		}))
	});
</script>

<svelte:head>
	<title>Frequently Asked Questions | Oxxan Sports</title>
	<link rel="canonical" href="https://oxxansports.com/faq" />
	<meta name="description" content="Answers to your questions about Oxxan Sports footwear, UK sizing (1-12), shoe care, orders, and stock availability." />
	{@html `<script type="application/ld+json">${faqJsonLd}</script>`}
</svelte:head>

<main class="static-page">
	<div class="static-page__content">
		<h1 class="static-page__title">Frequently Asked Questions</h1>

		{#each faqs as item (item.question)}
			<h2 class="static-page__subtitle">{item.question}</h2>
			<p class="static-page__paragraph">{item.answer}</p>
		{/each}
	</div>
</main>

<SimilarProducts />
