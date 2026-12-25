<script lang="ts">
	import { onMount } from 'svelte';
	import Field from '$lib/components/Field.svelte';
	import { goto } from '$app/navigation';
	import { auth } from '$lib/auth.svelte';
	import { cart } from '$lib/cart.svelte';
	import { checkoutDraft } from '$lib/checkout.svelte';
	import { toast } from '$lib/toast.svelte';
	import { API_BASE } from '$lib/config';
	
	interface Props {
		isSubmitting?: boolean;
	}

	let { isSubmitting = $bindable(false) }: Props = $props();

	onMount(async () => {
		if (!auth.token) return;
		try {
			const res = await fetch(`${API_BASE}/auth/me`, {
				headers: { Authorization: `Bearer ${auth.token}` }
			});
			if (!res.ok) return;
			const profile = await res.json();
			if (!checkoutDraft.customerName && profile.name) checkoutDraft.customerName = profile.name;
			if (!checkoutDraft.email && profile.email) checkoutDraft.email = profile.email;
			if (!checkoutDraft.phone && profile.phone) checkoutDraft.phone = profile.phone;
			if (!checkoutDraft.address && profile.address) checkoutDraft.address = profile.address;
			if (!checkoutDraft.apt && profile.apt) checkoutDraft.apt = profile.apt;
			if (!checkoutDraft.city && profile.city) checkoutDraft.city = profile.city;
			if (!checkoutDraft.userState && profile.state) checkoutDraft.userState = profile.state;
			if (!checkoutDraft.pin && profile.pin) checkoutDraft.pin = profile.pin;
		} catch {
			// Ignore profile prefill failure — user can still enter details manually
		}
	});

	const indianStates = [
		'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh',
		'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka',
		'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram',
		'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana',
		'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands',
		'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir',
		'Ladakh', 'Lakshadweep', 'Puducherry'
	];

	export function submit() {
		return handleProceed();
	}

	async function handleProceed() {
		if (cart.items.length === 0) return;
		
		if (!checkoutDraft.customerName || !checkoutDraft.email || !checkoutDraft.phone || !checkoutDraft.address || !checkoutDraft.city || !checkoutDraft.pin || !checkoutDraft.userState) {
			toast.show("Please fill out all required delivery and contact fields.");
			return;
		}

		const phoneDigits = checkoutDraft.phone.replace(/\D/g, '');
		if (phoneDigits.length < 10) {
			toast.show("Please enter a valid 10-digit phone number.");
			return;
		}

		if (!/^\d{6}$/.test(checkoutDraft.pin.trim())) {
			toast.show("Please enter a valid 6-digit PIN code.");
			return;
		}

		if (!checkoutDraft.email.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) {
			toast.show("Please enter a valid email address.");
			return;
		}

		const amountPaise = Math.round(cart.total * 100);
		if (amountPaise < 100) {
			toast.show('Order amount must be at least ₹1.00.');
			return;
		}

		if (typeof window === 'undefined' || !window.Razorpay) {
			toast.show('Payment checkout failed to load. Please refresh and try again.');
			return;
		}

		isSubmitting = true;

		const orderPayload = {
			customerName: checkoutDraft.customerName.trim(),
			email: checkoutDraft.email.trim(),
			phone: checkoutDraft.phone.trim(),
			address: checkoutDraft.address.trim(),
			apt: checkoutDraft.apt.trim(),
			city: checkoutDraft.city.trim(),
			state: checkoutDraft.userState,
			pin: checkoutDraft.pin.trim(),
			items: cart.items.map((item) => ({
				id: item.id,
				quantity: item.quantity,
				...(item.size ? { size: item.size } : {})
			}))
		};

		try {
			const headers: Record<string, string> = { 'Content-Type': 'application/json' };
			if (auth.token) headers['Authorization'] = `Bearer ${auth.token}`;

			// Server validates stock/sizes, computes exact price from DB, saves user address if signed in, and creates Razorpay order
			const createOrderRes = await fetch(`${API_BASE}/create-order`, {
				method: 'POST',
				headers,
				body: JSON.stringify(orderPayload)
			});

			const razorpayOrder = await createOrderRes.json();
			if (!createOrderRes.ok) {
				throw new Error(razorpayOrder.error || 'Failed to initiate payment.');
			}

			if (!razorpayOrder.key_id) {
				throw new Error('Payment gateway key is not configured on the server.');
			}

			const rzp = new window.Razorpay({
				key: razorpayOrder.key_id,
				amount: razorpayOrder.amount,
				currency: razorpayOrder.currency,
				order_id: razorpayOrder.order_id,
				name: 'Oxxan Sports',
				description: 'Footwear Order',
				prefill: {
					name: checkoutDraft.customerName,
					email: checkoutDraft.email,
					contact: checkoutDraft.phone
				},
				theme: {
					color: '#3223ee'
				},
				modal: {
					ondismiss: () => {
						toast.show('Payment cancelled.');
						isSubmitting = false;
					}
				},
				handler: async (response) => {
					try {
						const verifyRes = await fetch(`${API_BASE}/verify-payment`, {
							method: 'POST',
							headers: { 'Content-Type': 'application/json' },
							body: JSON.stringify({
								razorpay_order_id: response.razorpay_order_id,
								razorpay_payment_id: response.razorpay_payment_id,
								razorpay_signature: response.razorpay_signature
							})
						});

						const verifyData = await verifyRes.json();
						if (!verifyRes.ok || !verifyData.verified) {
							throw new Error(verifyData.error || 'Payment verification failed.');
						}

						cart.clear();
						goto(verifyData.orderId ? `/success?orderId=${encodeURIComponent(verifyData.orderId)}` : '/success');
					} catch (error: unknown) {
						if (error instanceof Error) {
							toast.show(error.message || 'Payment verification failed. Please contact support.');
						} else {
							toast.show('Payment verification failed. Please contact support.');
						}
					} finally {
						isSubmitting = false;
					}
				}
			});

			rzp.on('payment.failed', (response) => {
				const reason = response.error?.description || 'Payment failed. Please try again.';
				toast.show(reason);
				isSubmitting = false;
			});

			rzp.open();
		} catch (error: unknown) {
			if (error instanceof Error) {
				toast.show(error.message || 'Failed to initiate payment. Please try again.');
			} else {
				toast.show('Failed to initiate payment. Please try again.');
			}
			isSubmitting = false;
		}
	}
</script>

<div class="checkout">
	<div class="checkout__section">
		<h3>Delivery</h3>
		<div class="checkout__fieldset">
			<Field label="Name">
				<input type="text" placeholder="e.g. Aarav Sharma" aria-label="Full Name" autocomplete="name" bind:value={checkoutDraft.customerName} />
			</Field>

			<Field label="Address">
				<input type="text" placeholder="e.g. 12/4, Temple Road, Mylapore" aria-label="Address" autocomplete="address-line1" bind:value={checkoutDraft.address} />
			</Field>

			<Field label="Apartment/Suite">
				<input type="text" placeholder="e.g. Flat 3B, Krishna Apartments" aria-label="Apartment or Suite" autocomplete="address-line2" bind:value={checkoutDraft.apt} />
			</Field>

			<div class="checkout__row">
				<Field label="City">
					<input type="text" placeholder="e.g. Chennai" aria-label="City" autocomplete="address-level2" bind:value={checkoutDraft.city} />
				</Field>

				<Field label="State">
					<select aria-label="State" autocomplete="address-level1" bind:value={checkoutDraft.userState}>
						<option value="" disabled>Select State</option>
						{#each indianStates as s (s)}
							<option value={s}>{s}</option>
						{/each}
					</select>
				</Field>

				<Field label="PIN">
					<input type="text" placeholder="e.g. 600004" aria-label="PIN Code" autocomplete="postal-code" bind:value={checkoutDraft.pin} />
				</Field>
			</div>
		</div>
	</div>

	<div class="checkout__section">
		<h3>Contact</h3>
		<div class="checkout__fieldset">
			<Field label="Phone">
				<input type="tel" placeholder="e.g. +91 98765 43210" aria-label="Phone Number" autocomplete="tel" bind:value={checkoutDraft.phone} />
			</Field>

			<Field label="Email">
				<input type="email" placeholder="e.g. aarav.sharma@example.com" aria-label="Email Address" autocomplete="email" bind:value={checkoutDraft.email} />
			</Field>
		</div>
	</div>

	<button class="btn btn--primary" onclick={handleProceed} disabled={cart.items.length === 0 || isSubmitting}>
		{isSubmitting ? 'PROCESSING...' : 'PROCEED TO PAYMENT'}
	</button>
</div>

<style>
	.checkout {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: var(--spacing-lg);
	}
	
	.checkout__section h3 {
		color: var(--color-primary);
		margin-bottom: var(--spacing-lg);
	}

	.checkout__fieldset {
		width: 100%;
		padding: var(--spacing-lg);
		background-color: var(--color-surface);
	}

	.checkout__row {
		display: flex;
		gap: var(--spacing-md);
	}

	.checkout__row :global(.field) {
		flex: 1;
	}

	.checkout :global(.btn) {
		width: 100%;
		margin-top: var(--spacing-sm);
	}

	@media (max-width: 768px) {
		.checkout__row {
			flex-direction: column;
			gap: 0;
		}
	}
</style>
