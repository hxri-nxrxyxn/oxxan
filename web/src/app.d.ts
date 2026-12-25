// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}

	interface RazorpaySuccessResponse {
		razorpay_payment_id: string;
		razorpay_order_id: string;
		razorpay_signature: string;
	}

	interface RazorpayFailedResponse {
		error?: {
			code?: string;
			description?: string;
			source?: string;
			step?: string;
			reason?: string;
		};
	}

	interface RazorpayOptions {
		key: string;
		amount: number;
		currency: string;
		order_id: string;
		name: string;
		description?: string;
		prefill?: {
			name?: string;
			email?: string;
			contact?: string;
		};
		theme?: {
			color?: string;
		};
		modal?: {
			ondismiss?: () => void;
		};
		handler: (response: RazorpaySuccessResponse) => void | Promise<void>;
	}

	interface RazorpayInstance {
		open: () => void;
		on: (event: 'payment.failed', handler: (response: RazorpayFailedResponse) => void) => void;
	}

	interface Window {
		Razorpay?: new (options: RazorpayOptions) => RazorpayInstance;
	}
}

export {};
