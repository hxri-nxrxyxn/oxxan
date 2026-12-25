class CheckoutState {
	customerName = $state('');
	address = $state('');
	apt = $state('');
	city = $state('');
	userState = $state('');
	pin = $state('');
	phone = $state('');
	email = $state('');
}

export const checkoutDraft = new CheckoutState();
