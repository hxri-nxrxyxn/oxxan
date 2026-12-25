export interface Category {
	id: string;
	slug: string;
	name: string;
	image: string;
	categoryIds?: string[];
}

export interface GalleryImage {
	url: string;
	thumb_url: string;
	alt: string;
}

export interface ProductSize {
	size: string;
	stock: number;
}

export interface Product {
	id: string;
	title: string;
	subtitle: string;
	/** long description entered in the admin ("Description" field) */
	details: string;
	categoryId: string;
	color?: string;
	rating: number;
	mrp: number;
	salePrice: number;
	stock: number;
	image: string;
	highResImage?: string;
	gallery?: GalleryImage[];
	sizes?: ProductSize[];
}

export interface FilterOptions {
	searchQuery: string;
	sortBy: string;
	minPrice: number | null;
	maxPrice: number | null;
}

export interface CartItem {
	id: string;
	title: string;
	subtitle: string;
	image: string;
	rating: number;
	stock: number;
	mrp: number;
	price: number;
	quantity: number;
	size?: string;
}

export interface BannerItem {
	id: number;
	title?: string;
	desktopImageId: string;
	mobileImageId?: string | null;
	linkUrl?: string | null;
	displayOrder: number;
	isActive: number | boolean;
	desktopImage: string;
	desktopThumb?: string;
	mobileImage?: string | null;
	mobileThumb?: string | null;
}
