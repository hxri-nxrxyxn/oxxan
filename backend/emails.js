import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Resend } from 'resend';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let logoWhiteBase64 = null;
try {
	logoWhiteBase64 = fs.readFileSync(path.join(__dirname, 'assets', 'logo-white.png')).toString('base64');
} catch {
	logoWhiteBase64 = null;
}

function getLogoAttachment() {
	if (!logoWhiteBase64) return [];
	return [
		{
			filename: 'logo.png',
			content: logoWhiteBase64,
			contentType: 'image/png',
			contentId: 'oxxan-logo'
		}
	];
}

function getResendClient() {
	const apiKey = process.env.RESEND_API_KEY;
	if (!apiKey) return null;
	return new Resend(apiKey);
}

function escapeHtml(value) {
	return String(value ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

function formatInr(amount) {
	const num = Number(amount) || 0;
	return `₹${num.toLocaleString('en-IN')}`;
}

const STATUS_COPY = {
	new: {
		subject: (id) => `Order Confirmation & Invoice #INV-${id} — Oxxan Sports`,
		badge: 'ORDER INVOICE',
		heading: 'Order Confirmation & Invoice',
		body: 'Thank you for your purchase. We have received your payment and generated your order invoice below. You will be notified once your order is approved and dispatched.'
	},
	processing: {
		subject: (id) => `Order #INV-${id} Approved for Dispatch — Oxxan Sports`,
		badge: 'ORDER APPROVED',
		heading: 'Order Approved & Processing',
		body: 'Your order has been reviewed and approved. Our fulfillment team is currently preparing your items for shipment. Your invoice summary is included below for your records.'
	},
	shipped: {
		subject: (id) => `Dispatch Notice: Order #INV-${id} — Oxxan Sports`,
		badge: 'DISPATCHED',
		heading: 'Dispatch Confirmation',
		body: 'Your order has been dispatched via our courier partner. Estimated delivery is within 5–7 business days. Please retain the invoice summary below for your records.'
	},
	delivered: {
		subject: (id) => `Delivery Confirmation: Order #INV-${id} — Oxxan Sports`,
		badge: 'DELIVERED',
		heading: 'Delivery Confirmation',
		body: 'Your order has been marked as delivered. Thank you for choosing Oxxan Sports. For returns, exchanges, or sizing assistance, please contact our support team referencing your invoice number.'
	},
	cancelled: {
		subject: (id) => `Cancellation Notice: Order #INV-${id} — Oxxan Sports`,
		badge: 'CANCELLED',
		heading: 'Order Cancellation Notice',
		body: 'This order has been cancelled. If a payment was completed online, the applicable refund will be initiated to your original payment method in accordance with our return policy.'
	}
};

function formatDate(value) {
	const d = value ? new Date(value) : new Date();
	if (Number.isNaN(d.getTime())) return new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
	return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function renderOrderItemsTable(items) {
	const rows = (items || [])
		.map((item) => {
			const qty = Number(item.quantity) || 1;
			const unitPrice = Number(item.price) || 0;
			const sizeText = item.size ? ` &middot; Size ${escapeHtml(item.size)}` : '';
			return `
				<tr>
					<td style="padding: 10px 0; border-bottom: 1px solid #ececf5; color: #1f1b4d; font-size: 13px;">
						${escapeHtml(item.productName || item.title)}<span style="color: #6459eb;">${sizeText}</span>
					</td>
					<td style="padding: 10px 8px; border-bottom: 1px solid #ececf5; color: #1f1b4d; font-size: 13px; text-align: center;">
						${qty}
					</td>
					<td style="padding: 10px 8px; border-bottom: 1px solid #ececf5; color: #6459eb; font-size: 13px; text-align: right;">
						${formatInr(unitPrice)}
					</td>
					<td style="padding: 10px 0; border-bottom: 1px solid #ececf5; color: #1f1b4d; font-size: 13px; text-align: right; font-weight: 600;">
						${formatInr(unitPrice * qty)}
					</td>
				</tr>`;
		})
		.join('');

	return `
		<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse: collapse; margin-top: 18px;">
			<thead>
				<tr>
					<th align="left" style="padding: 8px 0; border-bottom: 2px solid #3223ee; color: #3223ee; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase;">Description</th>
					<th align="center" style="padding: 8px 8px; border-bottom: 2px solid #3223ee; color: #3223ee; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase;">Qty</th>
					<th align="right" style="padding: 8px 8px; border-bottom: 2px solid #3223ee; color: #3223ee; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase;">Unit Price</th>
					<th align="right" style="padding: 8px 0; border-bottom: 2px solid #3223ee; color: #3223ee; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase;">Amount</th>
				</tr>
			</thead>
			<tbody>${rows}</tbody>
		</table>`;
}

function renderEmailHtml({ order, items, copy, isAdminAlert = false }) {
	const addressLines = [
		escapeHtml(order.address),
		`${escapeHtml(order.city)}, ${escapeHtml(order.state)} &ndash; ${escapeHtml(order.pin)}`
	].join('<br>');

	const invoiceRef = `INV-${escapeHtml(order.id)}`;
	const invoiceDate = formatDate(order.createdAt);

	const badge = isAdminAlert ? 'ORDER INVOICE' : copy.badge;
	const heading = isAdminAlert ? `Order Invoice ${invoiceRef}` : copy.heading;
	const body = isAdminAlert
		? `A paid order has been placed by ${escapeHtml(order.customerName)} (${escapeHtml(order.email)}, ${escapeHtml(order.phone)}). Please review and approve this order in the admin console.`
		: copy.body;

	return `<!doctype html>
<html lang="en">
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<link href="https://fonts.googleapis.com/css2?family=Oswald:wght@700&display=swap" rel="stylesheet">
	<style>
		@import url('https://fonts.googleapis.com/css2?family=Oswald:wght@700&display=swap');
	</style>
</head>
<body style="margin: 0; padding: 24px 12px; background-color: #f6f6fa; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
	<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 580px; margin: 0 auto; background-color: #ffffff; border: 1px solid #ececf5;">
		<tr>
			<td style="padding: 20px 28px; background-color: #3223ee; color: #ffffff;">
				<table role="presentation" width="100%" cellspacing="0" cellpadding="0">
					<tr>
						<td valign="middle">
							<table role="presentation" cellspacing="0" cellpadding="0">
								<tr>
									${logoWhiteBase64 ? `<td valign="middle" style="padding-right: 10px;"><img src="cid:oxxan-logo" alt="Oxxan" width="32" height="25" style="display: block; border: 0; outline: none;" /></td>` : ''}
									<td valign="middle" style="font-family: 'Oswald', 'Arial Narrow', Impact, sans-serif; font-size: 28px; font-weight: 700; line-height: 1; letter-spacing: 0.02em; text-transform: uppercase; color: #ffffff;">OXXAN</td>
								</tr>
							</table>
						</td>
						<td align="right" valign="middle" style="font-size: 11px; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; color: #ffffff; opacity: 0.9;">Invoice ${invoiceRef}</td>
					</tr>
				</table>
			</td>
		</tr>
		<tr>
			<td style="padding: 28px;">
				<div style="display: inline-block; padding: 4px 10px; background-color: #ececf5; color: #3223ee; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase;">${badge}</div>
				<h1 style="margin: 14px 0 8px; font-size: 21px; color: #1f1b4d;">${heading}</h1>
				<p style="margin: 0 0 18px; color: #6459eb; font-size: 14px; line-height: 1.6;">${body}</p>

				<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding: 14px 16px; background-color: #f6f6fa; font-size: 13px; color: #1f1b4d; line-height: 1.6;">
					<tr>
						<td width="50%" valign="top">
							<strong style="color: #3223ee; font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase;">Invoice Number</strong><br>
							${invoiceRef}
						</td>
						<td width="50%" valign="top" align="right">
							<strong style="color: #3223ee; font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase;">Invoice Date</strong><br>
							${escapeHtml(invoiceDate)}
						</td>
					</tr>
					<tr>
						<td width="50%" valign="top" style="padding-top: 10px;">
							<strong style="color: #3223ee; font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase;">Order Reference</strong><br>
							#${escapeHtml(order.id)}
						</td>
						<td width="50%" valign="top" align="right" style="padding-top: 10px;">
							${order.razorpayPaymentId ? `<strong style="color: #3223ee; font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase;">Payment Reference</strong><br>${escapeHtml(order.razorpayPaymentId)}` : ''}
						</td>
					</tr>
				</table>

				${renderOrderItemsTable(items)}

				<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top: 14px;">
					<tr>
						<td style="font-size: 12px; color: #6459eb;">Prices are inclusive of applicable taxes.</td>
						<td align="right" style="font-size: 13px; font-weight: 700; color: #3223ee; text-transform: uppercase; padding-right: 12px;">Total Amount</td>
						<td align="right" style="font-size: 18px; font-weight: 800; color: #3223ee; white-space: nowrap;">${formatInr(order.total)}</td>
					</tr>
				</table>

				<div style="margin-top: 22px; padding-top: 16px; border-top: 1px solid #ececf5; font-size: 13px; color: #1f1b4d; line-height: 1.6;">
					<strong style="color: #3223ee; text-transform: uppercase; font-size: 11px; letter-spacing: 0.08em;">Billed &amp; Shipped To</strong><br>
					${escapeHtml(order.customerName)}<br>
					${addressLines}<br>
					Contact: ${escapeHtml(order.phone)}
				</div>

				<p style="margin: 22px 0 0; font-size: 13px; color: #1f1b4d; line-height: 1.6;">
					Regards,<br>
					<strong>Oxxan Sports</strong>
				</p>
			</td>
		</tr>
		<tr>
			<td style="padding: 18px 28px; background-color: #f6f6fa; color: #6459eb; font-size: 12px; text-align: center; line-height: 1.5;">
				This is a computer-generated order invoice from Oxxan Sports.<br>
				For enquiries, reply to this email or contact us on WhatsApp at +91 8943725330 &middot; oxxansports.com
			</td>
		</tr>
	</table>
</body>
</html>`;
}

export async function sendOrderEmail({ order, items, status }) {
	const resend = getResendClient();
	if (!resend) return { skipped: true, reason: 'RESEND_API_KEY not configured' };

	const copy = STATUS_COPY[status];
	if (!copy) return { skipped: true, reason: `Unknown status: ${status}` };

	const from = process.env.RESEND_FROM || 'Oxxan Sports <orders@oxxansports.com>';
	const adminEmail = process.env.ADMIN_NOTIFY_EMAIL;

	const results = {};

	const attachments = getLogoAttachment();

	// Customer email
	if (order?.email) {
		try {
			const res = await resend.emails.send({
				from,
				to: [order.email],
				subject: copy.subject(order.id),
				html: renderEmailHtml({ order, items, copy }),
				...(attachments.length > 0 ? { attachments } : {})
			});
			if (res.error) {
				console.error(`Resend customer email error (order #${order.id}, ${status}):`, res.error);
				results.customer = { ok: false, error: res.error };
			} else {
				results.customer = { ok: true, id: res.data?.id };
			}
		} catch (err) {
			console.error(`Resend customer email failed (order #${order.id}, ${status}):`, err?.message || err);
			results.customer = { ok: false, error: err?.message || String(err) };
		}
	}

	// Optional store owner notification when a new order arrives
	if (status === 'new' && adminEmail) {
		try {
			const res = await resend.emails.send({
				from,
				to: [adminEmail],
				subject: `Order Invoice #INV-${order.id} (${formatInr(order.total)}) — Oxxan Sports`,
				html: renderEmailHtml({ order, items, copy, isAdminAlert: true }),
				...(attachments.length > 0 ? { attachments } : {})
			});
			if (res.error) {
				console.error(`Resend admin email error (order #${order.id}):`, res.error);
				results.admin = { ok: false, error: res.error };
			} else {
				results.admin = { ok: true, id: res.data?.id };
			}
		} catch (err) {
			console.error(`Resend admin email failed (order #${order.id}):`, err?.message || err);
			results.admin = { ok: false, error: err?.message || String(err) };
		}
	}

	return results;
}
