function escapeHtml(value) {
	return String(value ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;');
}

function formatInr(amount) {
	const num = Number(amount) || 0;
	return `₹${num.toLocaleString('en-IN')}`;
}

function formatOrderMessage(order, items, status = 'new') {
	const isCancel = status === 'cancelled';
	const header = isCancel
		? `<b>ORDER CANCELLED · INV-${escapeHtml(order.id)}</b>`
		: `<b>ORDER RECEIVED · INV-${escapeHtml(order.id)}</b>`;

	const itemLines = (items || []).map((item) => {
		const qty = Number(item.quantity) || 1;
		const price = Number(item.price) || 0;
		const sizeText = item.size ? ` (UK ${escapeHtml(item.size)})` : '';
		return `• ${escapeHtml(item.productName || item.title)}${sizeText} × ${qty} — ${formatInr(price * qty)}`;
	});

	const lines = [
		header,
		'',
		`<b>Customer:</b> ${escapeHtml(order.customerName)}`,
		`<b>Phone:</b> ${escapeHtml(order.phone)}`,
		`<b>Email:</b> ${escapeHtml(order.email)}`,
		'',
		'<b>Items:</b>',
		...itemLines,
		'',
		`<b>Total:</b> ${formatInr(order.total)}`
	];

	if (order.razorpayPaymentId) {
		lines.push(`<b>Payment ID:</b> <code>${escapeHtml(order.razorpayPaymentId)}</code>`);
	}

	if (!isCancel) {
		lines.push(
			'',
			'<b>Delivery Address:</b>',
			`${escapeHtml(order.address)}`,
			`${escapeHtml(order.city)}, ${escapeHtml(order.state)} – ${escapeHtml(order.pin)}`
		);
	}

	return lines.join('\n');
}

export async function sendTelegramOrderAlert({ order, items, status = 'new' }) {
	const token = process.env.TELEGRAM_BOT_TOKEN;
	const rawChatIds = process.env.TELEGRAM_CHAT_ID;
	if (!token || !rawChatIds) {
		return { skipped: true, reason: 'TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not configured' };
	}

	const chatIds = rawChatIds
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean);

	if (chatIds.length === 0) {
		return { skipped: true, reason: 'TELEGRAM_CHAT_ID is empty' };
	}

	const text = formatOrderMessage(order, items, status);
	const url = `https://api.telegram.org/bot${token}/sendMessage`;

	const results = [];
	for (const chatId of chatIds) {
		try {
			const res = await fetch(url, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					chat_id: chatId,
					text,
					parse_mode: 'HTML',
					disable_web_page_preview: true
				})
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok || !data.ok) {
				console.error(`Telegram alert error (order #${order.id}, chat ${chatId}):`, data.description || res.status);
				results.push({ chatId, ok: false, error: data.description || `HTTP ${res.status}` });
			} else {
				results.push({ chatId, ok: true, messageId: data.result?.message_id });
			}
		} catch (err) {
			console.error(`Telegram alert failed (order #${order.id}, chat ${chatId}):`, err?.message || err);
			results.push({ chatId, ok: false, error: err?.message || String(err) });
		}
	}

	return { results };
}
