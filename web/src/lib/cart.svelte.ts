import type { CartItem, Product } from '$lib/types';

class CartState {
	items = $state<CartItem[]>([]);

	get total() {
		return this.items.reduce((total, item) => total + item.price * item.quantity, 0);
	}

	get count() {
		return this.items.reduce((total, item) => total + item.quantity, 0);
	}

	private find(id: string, size?: string) {
		return this.items.find((item) => item.id === id && (item.size ?? '') === (size ?? ''));
	}

	add(product: Product, quantity: number = 1, size?: string, stockOverride?: number) {
		const maxStock = stockOverride ?? product.stock;
		if (maxStock <= 0) return;
		const qty = Math.min(quantity, maxStock);
		const existingItem = this.find(product.id, size);

		if (existingItem) {
			existingItem.quantity = Math.min(existingItem.quantity + qty, maxStock);
		} else {
			this.items.push({
				id: product.id,
				title: product.title,
				subtitle: product.subtitle,
				image: product.image,
				rating: product.rating,
				stock: maxStock,
				mrp: product.mrp,
				price: product.salePrice,
				quantity: qty,
				size
			});
		}
	}

	increase(id: string, size?: string) {
		const item = this.find(id, size);
		if (item && item.quantity < item.stock) item.quantity += 1;
	}

	decrease(id: string, size?: string) {
		const item = this.find(id, size);
		if (item && item.quantity > 1) {
			item.quantity -= 1;
		}
	}

	remove(id: string, size?: string) {
		this.items = this.items.filter((i) => !(i.id === id && (i.size ?? '') === (size ?? '')));
	}

	clear() {
		this.items = [];
	}
}

export const cart = new CartState();
