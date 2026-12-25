import { getCategories, getProducts, isActiveCategory } from '$lib/data';
import { absoluteUrl, SITE_URL } from '$lib/config';

export const prerender = false;

function escapeXml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');
}

export async function GET({ fetch }) {
	const today = new Date().toISOString().split('T')[0];

	const [categories, products] = await Promise.all([
		getCategories(fetch),
		getProducts({}, fetch)
	]);

	const activeCategories = categories.filter(isActiveCategory);
	const categoryUrls = activeCategories
		.map(
			(cat) => `
	<url>
		<loc>${escapeXml(`${SITE_URL}/category/${cat.slug}`)}</loc>
		<lastmod>${today}</lastmod>
		<changefreq>daily</changefreq>
		<priority>0.8</priority>
	</url>`
		)
		.join('');

	const productUrls = products
		.map((product) => {
			const imgUrl = absoluteUrl(product.highResImage || product.image);
			const imageTag = imgUrl
				? `
		<image:image>
			<image:loc>${escapeXml(imgUrl)}</image:loc>
			<image:title>${escapeXml(`${product.title}${product.subtitle ? ` - ${product.subtitle}` : ''}`)}</image:title>
		</image:image>`
				: '';

			return `
	<url>
		<loc>${escapeXml(`${SITE_URL}/product/${product.id}`)}</loc>
		<lastmod>${today}</lastmod>
		<changefreq>weekly</changefreq>
		<priority>0.7</priority>${imageTag}
	</url>`;
		})
		.join('');

	const staticRoutes = [
		{ path: '/about', changefreq: 'monthly', priority: '0.5' },
		{ path: '/faq', changefreq: 'monthly', priority: '0.6' },
		{ path: '/blog', changefreq: 'weekly', priority: '0.6' },
		{ path: '/contact', changefreq: 'monthly', priority: '0.5' },
		{ path: '/support', changefreq: 'monthly', priority: '0.5' },
		{ path: '/shipping', changefreq: 'monthly', priority: '0.4' },
		{ path: '/return', changefreq: 'monthly', priority: '0.4' },
		{ path: '/privacy', changefreq: 'yearly', priority: '0.3' },
		{ path: '/terms', changefreq: 'yearly', priority: '0.3' },
		{ path: '/newsletter', changefreq: 'monthly', priority: '0.4' }
	];

	const staticUrls = staticRoutes
		.map(
			(r) => `
	<url>
		<loc>${SITE_URL}${r.path}</loc>
		<lastmod>${today}</lastmod>
		<changefreq>${r.changefreq}</changefreq>
		<priority>${r.priority}</priority>
	</url>`
		)
		.join('');

	const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
	<url>
		<loc>${SITE_URL}/</loc>
		<lastmod>${today}</lastmod>
		<changefreq>daily</changefreq>
		<priority>1.0</priority>
	</url>${staticUrls}${categoryUrls}${productUrls}
</urlset>`;

	return new Response(sitemap.trim(), {
		headers: {
			'Content-Type': 'application/xml; charset=utf-8',
			'Cache-Control': 'max-age=0, s-maxage=3600'
		}
	});
}
