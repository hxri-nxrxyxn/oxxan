import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import db from './db.js';
import multer from 'multer';
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import Razorpay from 'razorpay';
import { sendOrderEmail } from './emails.js';
import { sendTelegramOrderAlert } from './telegram.js';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { authenticateAdmin, authenticateUser, JWT_SECRET } from './middleware/auth.js';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '.env') });

const app = express();
const PORT = process.env.PORT || 3000;

// Trust the reverse proxy in front of Express so req.ip and express-rate-limit
// use the real client address from X-Forwarded-For instead of the proxy IP.
const trustProxyEnv = process.env.TRUST_PROXY;
if (trustProxyEnv === 'false') {
	app.set('trust proxy', false);
} else if (trustProxyEnv === 'true') {
	app.set('trust proxy', true);
} else if (trustProxyEnv !== undefined && trustProxyEnv !== '' && !Number.isNaN(Number(trustProxyEnv))) {
	app.set('trust proxy', Number(trustProxyEnv));
} else if (trustProxyEnv) {
	app.set('trust proxy', trustProxyEnv);
} else {
	app.set('trust proxy', 1);
}

const isDev = process.env.NODE_ENV !== 'production';

const allowedOrigins = process.env.CORS_ORIGINS 
	? process.env.CORS_ORIGINS.split(',').map(s => s.trim()) 
	: ['http://localhost:5173', 'http://localhost:5174', 'http://127.0.0.1:5173', 'http://127.0.0.1:5174'];

function isLocalOrPrivateOrigin(origin) {
	try {
		const parsed = new URL(origin);
		const hostname = parsed.hostname;
		// localhost, 127.0.0.1, [::1], or .local mDNS
		if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname.endsWith('.local')) {
			return true;
		}
		// Private IPv4 ranges (192.168.x.x, 10.x.x.x, 172.16.x.x - 172.31.x.x)
		if (
			/^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
			/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
			/^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(hostname)
		) {
			return true;
		}
		// Capacitor / mobile local schemas
		if (parsed.protocol === 'capacitor:' || parsed.protocol === 'ionic:' || parsed.protocol === 'file:') {
			return true;
		}
	} catch {
		if (origin.startsWith('capacitor://') || origin.startsWith('ionic://')) {
			return true;
		}
	}
	return false;
}

app.use(cors({
	origin: function (origin, callback) {
		// Allow requests with no origin (like mobile apps, curl, or server-to-server)
		if (!origin) return callback(null, true);
		
		// If CORS_ORIGINS is set to '*', allow all origins (e.g. for a fully public API)
		if (allowedOrigins.includes('*')) return callback(null, true);

		// Allow explicitly listed origins
		if (allowedOrigins.indexOf(origin) !== -1) return callback(null, true);

		// In development or when accessing from local network / Capacitor, allow automatically
		if (isDev || isLocalOrPrivateOrigin(origin)) {
			return callback(null, true);
		}

		const msg = 'The CORS policy for this site does not allow access from the specified Origin.';
		return callback(new Error(msg), false);
	},
	credentials: true
}));
// Razorpay webhook MUST receive the raw JSON body before express.json() parses it
app.post('/api/razorpay-webhook', express.raw({ type: 'application/json' }), (req, res) => {
	try {
		const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
		if (!webhookSecret) {
			return res.status(500).json({ error: 'Razorpay webhook secret is not configured' });
		}

		const signature = req.headers['x-razorpay-signature'];
		if (!signature || !Buffer.isBuffer(req.body)) {
			return res.status(400).json({ error: 'Missing webhook signature or raw body' });
		}

		const expectedSignature = crypto
			.createHmac('sha256', webhookSecret)
			.update(req.body)
			.digest('hex');

		const expectedBuf = Buffer.from(expectedSignature, 'utf8');
		const receivedBuf = Buffer.from(String(signature), 'utf8');

		if (expectedBuf.length !== receivedBuf.length || !crypto.timingSafeEqual(expectedBuf, receivedBuf)) {
			return res.status(400).json({ error: 'Invalid webhook signature' });
		}

		const payload = JSON.parse(req.body.toString('utf8'));
		const event = payload?.event;

		if (event === 'payment.captured' || event === 'order.paid') {
			const paymentEntity = payload?.payload?.payment?.entity;
			const orderEntity = payload?.payload?.order?.entity;
			const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id;
			const razorpayPaymentId = paymentEntity?.id || null;

			if (razorpayOrderId) {
				const result = fulfillPaidOrder({ razorpayOrderId, razorpayPaymentId });
				return res.json({ received: true, fulfilled: Boolean(result), orderId: result?.id ?? null });
			}
		}

		return res.json({ received: true });
	} catch (err) {
		return res.status(500).json({ error: err?.message || 'Webhook processing failed' });
	}
});

app.use(express.json());

const apiLimiter = rateLimit({
	windowMs: 15 * 60 * 1000,
	max: 1000,
	message: { error: 'Too many requests, please try again later.' }
});
const authLimiter = rateLimit({
	windowMs: 15 * 60 * 1000,
	max: 10,
	message: { error: 'Too many login attempts, please try again later.' }
});

app.use('/api/admin', authenticateAdmin);
app.use('/api', apiLimiter);

// API data is dynamic — never let browsers/tabs cache it so the storefront
// and admin app always reflect the latest live edits.
app.use('/api', (req, res, next) => {
	res.set('Cache-Control', 'no-store');
	next();
});

app.use('/assets/uploads', express.static(path.join(__dirname, '../web/static/assets/uploads')));
app.use('/assets', express.static(path.join(__dirname, '../web/static/assets')));

const upload = multer({ storage: multer.memoryStorage() });

// --- Image storage helpers ---
// Uploads are staged under uploads/_staging/ and relocated into their slug-based
// tree when the owning entity (category/product/tile) is saved. This keeps the
// folder structure aligned with slugs, and lets a slug rename move a whole
// subtree without orphaning files.
const UPLOADS_ROOT = path.join(__dirname, '../web/static/assets/uploads');
const WEB_STATIC = path.join(__dirname, '../web/static');

function safeFolder(name) {
	const clean = String(name || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/(^-|-$)+/g, '');
	if (!clean || clean === '.' || clean === '..') {
		throw new Error('Invalid folder slug');
	}
	return clean;
}

function ensureDir(dir) {
	fs.mkdirSync(dir, { recursive: true });
}

function moveFileSync(src, dest) {
	const absSrc = path.resolve(src);
	const absDest = path.resolve(dest);
	if (absSrc === absDest) return;
	if (!fs.existsSync(absSrc)) return;
	ensureDir(path.dirname(absDest));
	try {
		fs.renameSync(absSrc, absDest);
	} catch (err) {
		fs.copyFileSync(absSrc, absDest);
		fs.unlinkSync(absSrc);
	}
}

// Safely deletes an uploaded image file from disk only if no DB record still references its URL
function safeUnlinkUploadedFile(url) {
	if (!url || !url.startsWith('/assets/uploads/')) return;
	const stillReferenced = db.prepare(
		'SELECT COUNT(*) as count FROM images WHERE high_res_url = ? OR thumb_url = ?'
	).get(url, url).count;
	if (stillReferenced > 0) return;

	const diskPath = path.join(WEB_STATIC, url);
	if (fs.existsSync(diskPath)) {
		try { fs.unlinkSync(diskPath); } catch (e) {}
	}
}

// Moves an image (highres + thumb) into targetDir using a unique filename based
// on <base>-<uid>.webp so replacing an entity's image never overwrites an old
// file path or collides with another image row / browser cache.
function relocateImage(uid, targetDir, base) {
	if (!uid) return;
	const img = db.prepare('SELECT uid, high_res_url, thumb_url, alt_text, type FROM images WHERE uid = ?').get(uid);
	if (!img) return;

	const uniqueBase = base && base !== uid ? `${base}-${uid}` : uid;
	const highName = `${uniqueBase}.webp`;
	const thumbName = `${uniqueBase}-thumb.webp`;
	const highTarget = path.join(UPLOADS_ROOT, targetDir, highName);
	const thumbTarget = path.join(UPLOADS_ROOT, targetDir, thumbName);

	moveFileSync(path.join(WEB_STATIC, img.high_res_url), highTarget);
	moveFileSync(path.join(WEB_STATIC, img.thumb_url), thumbTarget);

	const highUrl = `/assets/uploads/${targetDir}/${highName}`;
	const thumbUrl = `/assets/uploads/${targetDir}/${thumbName}`;
	if (img.high_res_url !== highUrl || img.thumb_url !== thumbUrl) {
		db.prepare('UPDATE images SET high_res_url = ?, thumb_url = ? WHERE uid = ?').run(highUrl, thumbUrl, uid);
	}
}

// Deletes any image records (and their files) that are no longer referenced by
// any products, categories, tiles, or banners, unless staged in the last hour.
function cleanOrphanImages() {
	try {
		const orphans = db.prepare(`
			SELECT uid, high_res_url, thumb_url 
			FROM images i
			LEFT JOIN products p ON i.uid = p.imageId
			LEFT JOIN product_gallery pg ON i.uid = pg.imageId
			LEFT JOIN categories c ON i.uid = c.imageId
			LEFT JOIN layout_tiles lt ON i.uid = lt.imageId
			LEFT JOIN banners bd ON i.uid = bd.desktopImageId
			LEFT JOIN banners bm ON i.uid = bm.mobileImageId
			WHERE p.id IS NULL 
			  AND pg.productId IS NULL 
			  AND c.id IS NULL 
			  AND lt.id IS NULL
			  AND bd.id IS NULL
			  AND bm.id IS NULL
		`).all();
		
		const delStmt = db.prepare('DELETE FROM images WHERE uid = ?');
		
		for (const img of orphans) {
			const highresDisk = path.join(WEB_STATIC, img.high_res_url);
			
			// Only protect recent staging uploads (e.g. < 1 hr) that may be part of an in-progress form
			if (img.high_res_url.includes('/_staging/') && fs.existsSync(highresDisk)) {
				const stats = fs.statSync(highresDisk);
				const ageHours = (Date.now() - stats.mtimeMs) / (1000 * 60 * 60);
				if (ageHours < 1) continue; 
			}

			// Delete DB row FIRST so safeUnlinkUploadedFile accurately checks remaining references
			delStmt.run(img.uid);
			safeUnlinkUploadedFile(img.high_res_url);
			safeUnlinkUploadedFile(img.thumb_url);
		}
	} catch (e) {
		console.error('Orphan image cleanup failed:', e);
	}
}

// Recursively removes empty directories within a target directory
function removeEmptyDirectories(dir) {
    if (!fs.existsSync(dir)) return;
    if (dir === UPLOADS_ROOT) return; // Don't delete the root
    
    const files = fs.readdirSync(dir);
    if (files.length > 0) {
        files.forEach(file => {
            const fullPath = path.join(dir, file);
            if (fs.statSync(fullPath).isDirectory()) {
                removeEmptyDirectories(fullPath);
            }
        });
    }
    
    // Re-check if it's empty after cleaning children
    if (fs.readdirSync(dir).length === 0) {
        try {
            fs.rmdirSync(dir);
        } catch (err) {}
    }
}

function rewriteImageUrlsPrefix(oldPrefix, newPrefix) {
	const images = db.prepare('SELECT uid, high_res_url, thumb_url FROM images').all();
	const update = db.prepare('UPDATE images SET high_res_url = ?, thumb_url = ? WHERE uid = ?');
	for (const img of images) {
		const high = img.high_res_url.startsWith(oldPrefix) ? newPrefix + img.high_res_url.slice(oldPrefix.length) : img.high_res_url;
		const thumb = img.thumb_url.startsWith(oldPrefix) ? newPrefix + img.thumb_url.slice(oldPrefix.length) : img.thumb_url;
		if (high !== img.high_res_url || thumb !== img.thumb_url) {
			update.run(high, thumb, img.uid);
		}
	}
}

// Moves a product's cover + gallery images into uploads/<category>/<productId>/,
// with the cover named example.webp and gallery images under listing/.
function relocateProductImages(product) {
	const folder = `${safeFolder(product.categoryId)}/${safeFolder(product.id)}`;
	const gallery = db.prepare('SELECT imageId FROM product_gallery WHERE productId = ? ORDER BY displayOrder ASC').all(product.id);
	const imageIds = [];
	if (product.imageId) imageIds.push(product.imageId);
	for (const g of gallery) {
		if (g.imageId && !imageIds.includes(g.imageId)) imageIds.push(g.imageId);
	}
	for (const uid of imageIds) {
		const isCover = uid === product.imageId;
		relocateImage(uid, isCover ? folder : `${folder}/listing`, isCover ? 'example' : uid);
	}
}

// Attach per-size stock rows to product payloads (shoe sizing).
function attachProductSizes(products) {
	const getSizes = db.prepare('SELECT size, stock FROM product_sizes WHERE productId = ? ORDER BY CAST(size AS INTEGER), size');
	for (const p of products) {
		p.sizes = getSizes.all(p.id);
	}
	return products;
}

// --- Public Endpoints (for Web) ---

app.get('/api/banners', (req, res) => {
	try {
		const banners = db.prepare(`
			SELECT b.id, b.title, b.desktopImageId, b.mobileImageId, b.linkUrl, b.displayOrder, b.isActive,
			       d.high_res_url as desktopImage, d.thumb_url as desktopThumb,
			       m.high_res_url as mobileImage, m.thumb_url as mobileThumb
			FROM banners b
			LEFT JOIN images d ON b.desktopImageId = d.uid
			LEFT JOIN images m ON b.mobileImageId = m.uid
			WHERE b.isActive = 1
			ORDER BY b.displayOrder ASC, b.id ASC
		`).all();
		res.json(banners);
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.get('/api/tiles', (req, res) => {
	try {
		const tiles = db.prepare(`
			SELECT t.id, t.title as name, i.thumb_url as image
			FROM layout_tiles t
			LEFT JOIN images i ON t.imageId = i.uid
			ORDER BY t.id ASC
		`).all();
		
		const getCats = db.prepare('SELECT categoryId FROM layout_tile_categories WHERE tileId = ?');
		
		tiles.forEach(t => {
			t.id = String(t.id); // Web expects string ID
			t.categoryIds = getCats.all(t.id).map(c => c.categoryId);
		});
		res.json(tiles);
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.get('/api/categories', (req, res) => {
	try {
		const categories = db.prepare(`
			SELECT c.id, c.name, i.thumb_url as image 
			FROM categories c 
			LEFT JOIN images i ON c.imageId = i.uid
		`).all();
		res.json(categories);
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.get('/api/products', (req, res) => {
	try {
		const { categoryId, tileId, q, limit } = req.query;
		let query = `
			SELECT p.id, p.title, TRIM(COALESCE(c.name, '')) as subtitle, p.subtitle as details, p.categoryId, p.color, p.rating, p.mrp, p.salePrice, p.stock, i.thumb_url as image 
			FROM products p 
			JOIN categories c ON p.categoryId = c.id
			JOIN images i ON p.imageId = i.uid 
			WHERE 1=1
		`;
		const params = [];

		if (categoryId) {
			query += ' AND p.categoryId = ?';
			params.push(categoryId);
		}

		if (tileId) {
			const cats = db.prepare('SELECT categoryId FROM layout_tile_categories WHERE tileId = ?').all(tileId).map(c => c.categoryId);
			if (cats.length > 0) {
				const placeholders = cats.map(() => '?').join(',');
				query += ` AND p.categoryId IN (${placeholders})`;
				params.push(...cats);
			} else {
				// No categories assigned to this tile, return empty
				query += ' AND 1=0';
			}
		}

		if (q) {
			query += ' AND (p.title LIKE ? OR p.subtitle LIKE ? OR c.name LIKE ?)';
			params.push(`%${q}%`, `%${q}%`, `%${q}%`);
		}

		if (limit) {
			query += ' LIMIT ?';
			params.push(Number(limit));
		}

		const products = db.prepare(query).all(...params);
		res.json(attachProductSizes(products));
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.get('/api/products/:id', (req, res) => {
	try {
		const product = db.prepare(`
			SELECT p.id, p.title, TRIM(COALESCE(c.name, '')) as subtitle, p.subtitle as details, p.categoryId, p.color, p.rating, p.mrp, p.salePrice, p.stock, i.thumb_url as image, i.high_res_url as highResImage 
			FROM products p 
			JOIN categories c ON p.categoryId = c.id
			JOIN images i ON p.imageId = i.uid 
			WHERE p.id = ?
		`).get(req.params.id);
		
		if (product) {
			attachProductSizes([product]);
			// Fetch full gallery
			product.gallery = db.prepare(`
				SELECT i.high_res_url as url, i.thumb_url, i.alt_text as alt 
				FROM product_gallery pg 
				JOIN images i ON pg.imageId = i.uid 
				WHERE pg.productId = ? 
				ORDER BY pg.displayOrder ASC
			`).all(req.params.id);
			
			res.json(product);
		} else {
			res.status(404).json({ error: 'Product not found' });
		}
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

// --- Razorpay Payment Helpers & Endpoints ---

const checkoutOrderSchema = z.object({
	customerName: z.string().min(1),
	email: z.string().email(),
	phone: z.string().min(10),
	address: z.string().min(1),
	apt: z.string().optional(),
	city: z.string().min(1),
	state: z.string().min(1),
	pin: z.string().regex(/^\d{6}$/, 'PIN code must be 6 digits'),
	items: z.array(z.object({
		id: z.string().min(1),
		quantity: z.number().int().min(1),
		size: z.string().optional()
	})).min(1)
});

function getRazorpayClient() {
	const keyId = process.env.RAZORPAY_KEY_ID;
	const keySecret = process.env.RAZORPAY_KEY_SECRET;
	if (!keyId || !keySecret) {
		return null;
	}
	return new Razorpay({
		key_id: keyId,
		key_secret: keySecret
	});
}

function verifyRazorpaySignature(razorpayOrderId, razorpayPaymentId, razorpaySignature) {
	const keySecret = process.env.RAZORPAY_KEY_SECRET;
	if (!keySecret) {
		throw Object.assign(new Error('Razorpay secret is not configured on the server'), { statusCode: 500 });
	}
	const expectedSignature = crypto
		.createHmac('sha256', keySecret)
		.update(`${razorpayOrderId}|${razorpayPaymentId}`)
		.digest('hex');

	const expectedBuf = Buffer.from(expectedSignature, 'utf8');
	const receivedBuf = Buffer.from(String(razorpaySignature), 'utf8');

	return expectedBuf.length === receivedBuf.length && crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

// Validates products, sizes, stock, and computes authoritative server-side totals from SQLite
function validateAndPriceItems(items) {
	const getProduct = db.prepare('SELECT id, title, stock, salePrice FROM products WHERE id = ?');
	const getSizeStock = db.prepare('SELECT stock FROM product_sizes WHERE productId = ? AND size = ?');
	const hasSizes = db.prepare('SELECT COUNT(*) as count FROM product_sizes WHERE productId = ?');

	// Aggregate quantities per (productId, size) so duplicate cart entries can't bypass stock checks
	const grouped = new Map();
	for (const item of items) {
		const sizeKey = item.size ? String(item.size).trim() : '';
		const key = `${item.id}::${sizeKey}`;
		grouped.set(key, (grouped.get(key) || 0) + item.quantity);
	}

	const pricedItems = [];
	let totalRupees = 0;

	for (const [key, quantity] of grouped.entries()) {
		const sepIdx = key.indexOf('::');
		const productId = key.slice(0, sepIdx);
		const size = key.slice(sepIdx + 2) || undefined;

		const product = getProduct.get(productId);
		if (!product) {
			return { error: `Product not found: ${productId}`, status: 400 };
		}

		const sizeCount = hasSizes.get(productId).count;
		if (sizeCount > 0) {
			if (!size) {
				return { error: `Please select a size for ${product.title}`, status: 400 };
			}
			const sizeRow = getSizeStock.get(productId, size);
			if (!sizeRow) {
				return { error: `Size ${size} is not available for ${product.title}`, status: 400 };
			}
			if (sizeRow.stock < quantity) {
				return { error: `Insufficient stock for ${product.title} (size ${size}, only ${sizeRow.stock} left)`, status: 400 };
			}
		} else if (product.stock < quantity) {
			return { error: `Insufficient stock for ${product.title} (only ${product.stock} left)`, status: 400 };
		}

		const unitPrice = Number(product.salePrice);
		totalRupees += unitPrice * quantity;
		pricedItems.push({
			id: product.id,
			title: product.title,
			price: unitPrice,
			quantity,
			size: size || null
		});
	}

	const amountPaise = Math.round(totalRupees * 100);
	if (!Number.isInteger(amountPaise) || amountPaise < 100) {
		return { error: 'Order total must be at least ₹1.00 (100 paise)', status: 400 };
	}

	return { pricedItems, totalRupees: Number(totalRupees.toFixed(2)), amountPaise };
}

// Fire-and-forget order lifecycle email (never blocks or fails checkout/admin mutations)
function notifyOrderStatus(orderId, status) {
	try {
		const order = db.prepare(`
			SELECT id, customerName, email, phone, address, city, state, pin, total, status, razorpayPaymentId, createdAt
			FROM orders WHERE id = ?
		`).get(orderId);
		if (!order) return;
		const items = db.prepare(`
			SELECT productId, productName, quantity, price, size
			FROM order_items WHERE orderId = ?
		`).all(orderId);
		sendOrderEmail({ order, items, status }).catch((err) => {
			console.error(`Order email error (#${orderId}, ${status}):`, err?.message || err);
		});
		if (status === 'new' || status === 'cancelled') {
			sendTelegramOrderAlert({ order, items, status }).catch((err) => {
				console.error(`Telegram order alert error (#${orderId}, ${status}):`, err?.message || err);
			});
		}
	} catch (err) {
		console.error(`Failed to load order #${orderId} for email:`, err?.message || err);
	}
}

// Idempotent order fulfillment used by BOTH /api/verify-payment and /api/razorpay-webhook
function fulfillPaidOrder({ razorpayOrderId, razorpayPaymentId }) {
	const existing = db.prepare('SELECT id FROM orders WHERE razorpayOrderId = ?').get(razorpayOrderId);
	if (existing) {
		return { id: existing.id, alreadyFulfilled: true };
	}

	const pending = db.prepare('SELECT payload, amountPaise FROM pending_payments WHERE razorpayOrderId = ?').get(razorpayOrderId);
	if (!pending) {
		return null;
	}

	const orderData = JSON.parse(pending.payload);

	const insertOrder = db.prepare(`
		INSERT INTO orders (customerName, email, phone, address, city, state, pin, total, status, razorpayOrderId, razorpayPaymentId, paymentStatus)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?, 'paid')
	`);
	const insertItem = db.prepare(`
		INSERT INTO order_items (orderId, productId, productName, quantity, price, size)
		VALUES (?, ?, ?, ?, ?, ?)
	`);
	const updateStock = db.prepare(`
		UPDATE products
		SET stock = MAX(0, stock - ?), sold = sold + ?
		WHERE id = ?
	`);
	const updateSizeStock = db.prepare(`
		UPDATE product_sizes
		SET stock = MAX(0, stock - ?)
		WHERE productId = ? AND size = ?
	`);
	const deletePending = db.prepare('DELETE FROM pending_payments WHERE razorpayOrderId = ?');

	const tx = db.transaction(() => {
		const checkAgain = db.prepare('SELECT id FROM orders WHERE razorpayOrderId = ?').get(razorpayOrderId);
		if (checkAgain) {
			return { id: checkAgain.id, alreadyFulfilled: true };
		}

		const result = insertOrder.run(
			orderData.customerName,
			orderData.email,
			orderData.phone,
			orderData.address,
			orderData.city,
			orderData.state,
			orderData.pin,
			orderData.total,
			razorpayOrderId,
			razorpayPaymentId || null
		);
		const orderId = Number(result.lastInsertRowid);

		for (const item of orderData.items) {
			updateStock.run(item.quantity, item.quantity, item.id);
			if (item.size) {
				updateSizeStock.run(item.quantity, item.id, item.size);
			}
			insertItem.run(orderId, item.id, item.title, item.quantity, item.price, item.size || null);
		}

		deletePending.run(razorpayOrderId);
		return { id: orderId, alreadyFulfilled: false };
	});

	const fulfilled = tx();
	if (fulfilled && !fulfilled.alreadyFulfilled) {
		notifyOrderStatus(fulfilled.id, 'new');
	}
	return fulfilled;
}

app.post('/api/create-order', async (req, res) => {
	try {
		const parsed = checkoutOrderSchema.safeParse(req.body);
		if (!parsed.success) {
			return res.status(400).json({ error: 'Invalid checkout details', details: parsed.error.issues });
		}

		const { customerName, email, phone, address, apt = '', city, state, pin, items } = parsed.data;
		const pricing = validateAndPriceItems(items);
		if (pricing.error) {
			return res.status(pricing.status).json({ error: pricing.error });
		}

		// If user is signed in, save their latest delivery details for future checkouts
		const authHeader = req.headers.authorization;
		if (authHeader && authHeader.startsWith('Bearer ')) {
			try {
				const decoded = jwt.verify(authHeader.split(' ')[1], JWT_SECRET);
				if (decoded?.email && decoded.role !== 'admin') {
					db.prepare(`
						UPDATE users
						SET name = ?, phone = ?, address = ?, apt = ?, city = ?, state = ?, pin = ?
						WHERE email = ?
					`).run(
						customerName.trim(),
						phone.trim(),
						address.trim(),
						apt.trim(),
						city.trim(),
						state.trim(),
						pin.trim(),
						decoded.email
					);
				}
			} catch {
				// Ignore invalid/expired token for guest checkout
			}
		}

		const razorpay = getRazorpayClient();
		if (!razorpay) {
			return res.status(500).json({ error: 'Razorpay credentials are not configured on the server' });
		}

		const order = await razorpay.orders.create({
			amount: pricing.amountPaise,
			currency: 'INR',
			receipt: `oxxan_${Date.now()}`.slice(0, 40)
		});

		const pendingPayload = {
			customerName: customerName.trim(),
			email: email.trim(),
			phone: phone.trim(),
			address: `${address.trim()} ${apt.trim()}`.trim(),
			city: city.trim(),
			state: state.trim(),
			pin: pin.trim(),
			total: pricing.totalRupees,
			items: pricing.pricedItems
		};

		// Prune stale unpaid checkouts older than 24 hours
		db.prepare("DELETE FROM pending_payments WHERE createdAt < datetime('now', '-1 day')").run();
		db.prepare('INSERT INTO pending_payments (razorpayOrderId, payload, amountPaise) VALUES (?, ?, ?)').run(
			order.id,
			JSON.stringify(pendingPayload),
			pricing.amountPaise
		);

		return res.json({
			order_id: order.id,
			amount: order.amount,
			currency: order.currency,
			key_id: process.env.RAZORPAY_KEY_ID
		});
	} catch (err) {
		const statusCode = err?.statusCode;
		const errorMessage = err?.error?.description || err?.message || 'Failed to create Razorpay order';
		if (statusCode === 401) {
			return res.status(401).json({ error: errorMessage });
		}
		return res.status(500).json({ error: errorMessage });
	}
});

app.post('/api/verify-payment', (req, res) => {
	try {
		const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body ?? {};

		if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
			return res.status(400).json({
				verified: false,
				error: 'Missing required payment verification fields'
			});
		}

		const isValid = verifyRazorpaySignature(razorpay_order_id, razorpay_payment_id, razorpay_signature);
		if (!isValid) {
			return res.status(400).json({
				verified: false,
				error: 'Invalid payment signature'
			});
		}

		const fulfilled = fulfillPaidOrder({
			razorpayOrderId: razorpay_order_id,
			razorpayPaymentId: razorpay_payment_id
		});
		if (!fulfilled) {
			return res.status(404).json({
				verified: false,
				error: 'Pending order not found for this payment'
			});
		}

		return res.json({
			verified: true,
			message: 'Payment verified and order confirmed',
			order_id: razorpay_order_id,
			payment_id: razorpay_payment_id,
			orderId: fulfilled.id
		});
	} catch (err) {
		return res.status(err?.statusCode || 500).json({
			verified: false,
			error: err?.message || 'Payment verification failed'
		});
	}
});

// Direct order creation now requires a valid verified Razorpay payment
app.post('/api/orders', (req, res) => {
	try {
		const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body ?? {};
		if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
			return res.status(402).json({ error: 'Verified Razorpay payment is required to place an order' });
		}

		const isValid = verifyRazorpaySignature(razorpay_order_id, razorpay_payment_id, razorpay_signature);
		if (!isValid) {
			return res.status(400).json({ error: 'Invalid payment signature' });
		}

		const fulfilled = fulfillPaidOrder({
			razorpayOrderId: razorpay_order_id,
			razorpayPaymentId: razorpay_payment_id
		});
		if (!fulfilled) {
			return res.status(404).json({ error: 'Pending order not found for this payment' });
		}

		return res.json({ id: fulfilled.id, message: 'Order created successfully' });
	} catch (err) {
		return res.status(err?.statusCode || 500).json({ error: err?.message || 'Failed to finalize order' });
	}
});

app.get('/api/orders', authenticateUser, (req, res) => {
	try {
		const rawOrders = db.prepare('SELECT * FROM orders WHERE email = ? ORDER BY createdAt DESC').all(req.user.email);
		const getItems = db.prepare(`
			SELECT oi.productId as id, oi.productName as title, oi.quantity, oi.price, oi.size, 
			       p.subtitle, p.mrp, i.thumb_url as image, p.stock
			FROM order_items oi
			LEFT JOIN products p ON oi.productId = p.id
			LEFT JOIN images i ON p.imageId = i.uid
			WHERE oi.orderId = ?
		`);
		
		const orders = rawOrders.map(o => {
			const items = getItems.all(o.id);
			return {
				id: o.id,
				total: o.total,
				status: o.status,
				createdAt: o.createdAt,
				items: items
			};
		});
		res.json(orders);
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.post('/api/orders/:id/cancel', authenticateUser, (req, res) => {
	try {
		const { id } = req.params;
		const order = db.prepare('SELECT id, status FROM orders WHERE id = ? AND email = ?').get(id, req.user.email);
		if (!order) {
			return res.status(404).json({ error: 'Order not found' });
		}
		if (order.status !== 'pending' && order.status !== 'new') {
			return res.status(400).json({ error: 'Cannot cancel an order that is already ' + order.status });
		}

		const items = db.prepare('SELECT productId, quantity, size FROM order_items WHERE orderId = ?').all(id);
		const updateStock = db.prepare('UPDATE products SET stock = stock + ?, sold = MAX(0, sold - ?) WHERE id = ?');
		const updateSizeStock = db.prepare('UPDATE product_sizes SET stock = stock + ? WHERE productId = ? AND size = ?');
		const transaction = db.transaction(() => {
			db.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ?").run(id);
			for (const item of items) {
				updateStock.run(item.quantity, item.quantity, item.productId);
				if (item.size) updateSizeStock.run(item.quantity, item.productId, item.size);
			}
		});
		transaction();

		notifyOrderStatus(id, 'cancelled');
		res.json({ message: 'Order cancelled successfully' });
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.post('/api/auth/login', authLimiter, (req, res) => {
	try {
		const { email, password } = req.body;
		if (!email || !password) {
			return res.status(400).json({ error: 'Email and password are required' });
		}
		
		if (email === 'admin@oxxansports.com' && password === 'demo1234') {
			const token = jwt.sign({ name: 'Renil Poyyara', email, role: 'admin' }, JWT_SECRET, { expiresIn: '12h' });
			return res.json({ token, message: 'Logged in successfully' });
		}
		
		const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
		if (!user) {
			return res.status(401).json({ error: 'Invalid credentials. Please try again.' });
		}
		
		const isMatch = bcrypt.compareSync(password, user.password);
		if (!isMatch) {
			return res.status(401).json({ error: 'Invalid credentials. Please try again.' });
		}
		
		const token = jwt.sign({ id: user.id, name: user.name, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '12h' });
		return res.json({ token, message: 'Logged in successfully' });
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.post('/api/auth/signup', (req, res) => {
	try {
		const { name, email, password } = req.body;
		if (!name || !email || !password) {
			return res.status(400).json({ error: 'Name, email, and password are required' });
		}
		if (password.length < 8) {
			return res.status(400).json({ error: 'Password must be at least 8 characters long' });
		}
		
		const existingUser = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
		if (existingUser) {
			return res.status(400).json({ error: 'An account with this email already exists' });
		}
		
		const hashedPassword = bcrypt.hashSync(password, 10);
		const stmt = db.prepare('INSERT INTO users (name, email, password) VALUES (?, ?, ?)');
		const info = stmt.run(name, email, hashedPassword);
		
		const token = jwt.sign({ id: info.lastInsertRowid, name, email, role: 'user' }, JWT_SECRET, { expiresIn: '12h' });
		res.json({ token, message: 'Account created successfully' });
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.get('/api/auth/me', authenticateUser, (req, res) => {
	try {
		const user = db.prepare('SELECT name, email, phone, address, apt, city, state, pin FROM users WHERE email = ?').get(req.user.email);
		const lastOrder = db.prepare('SELECT customerName, phone, address, city, state, pin FROM orders WHERE email = ? ORDER BY createdAt DESC LIMIT 1').get(req.user.email);

		return res.json({
			name: user?.name || lastOrder?.customerName || req.user.name || '',
			email: user?.email || req.user.email || '',
			phone: user?.phone || lastOrder?.phone || '',
			address: user?.address || lastOrder?.address || '',
			apt: user?.apt || '',
			city: user?.city || lastOrder?.city || '',
			state: user?.state || lastOrder?.state || '',
			pin: user?.pin || lastOrder?.pin || ''
		});
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.put('/api/auth/profile', authenticateUser, (req, res) => {
	try {
		const { name, phone, address, apt, city, state, pin } = req.body ?? {};
		db.prepare(`
			UPDATE users
			SET name = COALESCE(?, name),
			    phone = ?,
			    address = ?,
			    apt = ?,
			    city = ?,
			    state = ?,
			    pin = ?
			WHERE email = ?
		`).run(
			name ? String(name).trim() : null,
			phone ? String(phone).trim() : '',
			address ? String(address).trim() : '',
			apt ? String(apt).trim() : '',
			city ? String(city).trim() : '',
			state ? String(state).trim() : '',
			pin ? String(pin).trim() : '',
			req.user.email
		);
		return res.json({ message: 'Profile saved' });
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

// --- Admin Endpoints (for App) ---

app.get('/api/admin/orders', (req, res) => {
	try {
		const rawOrders = db.prepare('SELECT id, customerName, email, phone, address, city, state, pin, total, status, createdAt FROM orders ORDER BY createdAt DESC').all();
		const getItems = db.prepare('SELECT productId, productName, quantity, price, size FROM order_items WHERE orderId = ?');
		
		// Map backend orders to app expected format
		const orders = rawOrders.flatMap(o => {
			const items = getItems.all(o.id);
			return items.map((item, index) => ({
				id: `${o.id}-${index}`, // composite ID for UI if needed, or just o.id
				orderId: o.id,
				customer: o.customerName,
				email: o.email,
				phone: o.phone,
				address: o.address,
				city: o.city,
				state: o.state,
				pin: o.pin,
				item: item.productName,
				productId: item.productId,
				size: item.size,
				qty: item.quantity,
				total: item.price * item.quantity,
				status: o.status === 'pending' ? 'new' : o.status,
				time: o.createdAt
			}));
		});
		
		res.json(orders);
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.put('/api/admin/orders/:id/status', (req, res) => {
	try {
		const { status } = req.body;
		
		let previousStatus = null;
		const transaction = db.transaction(() => {
			const order = db.prepare('SELECT status FROM orders WHERE id = ?').get(req.params.id);
			if (!order) throw new Error('Order not found');
			previousStatus = order.status;

			const items = db.prepare('SELECT productId, quantity, size FROM order_items WHERE orderId = ?').all(req.params.id);

			// Moving to cancelled: restore stock and decrement sold
			if (status === 'cancelled' && order.status !== 'cancelled') {
				const restoreStock = db.prepare('UPDATE products SET stock = stock + ?, sold = MAX(0, sold - ?) WHERE id = ?');
				const restoreSizeStock = db.prepare('UPDATE product_sizes SET stock = stock + ? WHERE productId = ? AND size = ?');
				for (const item of items) {
					restoreStock.run(item.quantity, item.quantity, item.productId);
					if (item.size) restoreSizeStock.run(item.quantity, item.productId, item.size);
				}
			} else if (order.status === 'cancelled' && status !== 'cancelled') {
				// Reopening a cancelled order: re-deduct stock so toggling status can't inflate inventory
				const deductStock = db.prepare('UPDATE products SET stock = MAX(0, stock - ?), sold = sold + ? WHERE id = ?');
				const deductSizeStock = db.prepare('UPDATE product_sizes SET stock = MAX(0, stock - ?) WHERE productId = ? AND size = ?');
				for (const item of items) {
					deductStock.run(item.quantity, item.quantity, item.productId);
					if (item.size) deductSizeStock.run(item.quantity, item.productId, item.size);
				}
			}

			db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, req.params.id);
		});
		
		transaction();
		if (status && status !== previousStatus) {
			notifyOrderStatus(req.params.id, status);
		}
		res.json({ message: 'Order status updated' });
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.get('/api/admin/products', (req, res) => {
	try {
		const products = db.prepare(`
			SELECT p.id, p.title as name, p.categoryId as category, p.subtitle as details, p.color, p.salePrice as price, p.mrp as offerPrice, 
				   p.stock, p.sold, p.demand, p.deadStockDays, p.createdAt, p.imageId, i.thumb_url as image, '#f4f4f5' as imageTone
			FROM products p 
			JOIN images i ON p.imageId = i.uid 
		`).all();
		
		for (const p of products) {
			const gallery = db.prepare('SELECT imageId FROM product_gallery WHERE productId = ? ORDER BY displayOrder ASC').all(p.id);
			p.images = gallery.map(g => g.imageId);
		}
		attachProductSizes(products);
		
		res.json(products);
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.get('/api/admin/banners', (req, res) => {
	try {
		const banners = db.prepare(`
			SELECT b.id, b.title, b.desktopImageId, b.mobileImageId, b.linkUrl, b.displayOrder, b.isActive, b.createdAt,
			       d.high_res_url as desktopImage, d.thumb_url as desktopThumb,
			       m.high_res_url as mobileImage, m.thumb_url as mobileThumb
			FROM banners b
			LEFT JOIN images d ON b.desktopImageId = d.uid
			LEFT JOIN images m ON b.mobileImageId = m.uid
			ORDER BY b.displayOrder ASC, b.id ASC
		`).all();
		res.json(banners);
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.post('/api/admin/banners', (req, res) => {
	try {
		const { title, desktopImageId, mobileImageId, linkUrl, displayOrder, isActive } = req.body;
		if (!desktopImageId) {
			return res.status(400).json({ error: 'Desktop banner image is required' });
		}
		const stmt = db.prepare(`
			INSERT INTO banners (title, desktopImageId, mobileImageId, linkUrl, displayOrder, isActive)
			VALUES (?, ?, ?, ?, ?, ?)
		`);
		const result = stmt.run(
			title || '',
			desktopImageId,
			mobileImageId || null,
			linkUrl || '',
			displayOrder !== undefined ? Number(displayOrder) : 0,
			isActive !== undefined ? (isActive ? 1 : 0) : 1
		);
		relocateImage(desktopImageId, 'banners', `banner-${result.lastInsertRowid}-desktop`);
		if (mobileImageId) {
			relocateImage(mobileImageId, 'banners', `banner-${result.lastInsertRowid}-mobile`);
		}
		res.json({ id: result.lastInsertRowid, message: 'Banner created successfully' });
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.put('/api/admin/banners/:id', (req, res) => {
	try {
		const { id } = req.params;
		const { title, desktopImageId, mobileImageId, linkUrl, displayOrder, isActive } = req.body;
		if (!desktopImageId) {
			return res.status(400).json({ error: 'Desktop banner image is required' });
		}
		const oldBanner = db.prepare('SELECT desktopImageId, mobileImageId FROM banners WHERE id = ?').get(id);
		if (!oldBanner) {
			return res.status(404).json({ error: 'Banner not found' });
		}

		db.prepare(`
			UPDATE banners 
			SET title = ?, desktopImageId = ?, mobileImageId = ?, linkUrl = ?, displayOrder = ?, isActive = ?
			WHERE id = ?
		`).run(
			title || '',
			desktopImageId,
			mobileImageId || null,
			linkUrl || '',
			displayOrder !== undefined ? Number(displayOrder) : 0,
			isActive !== undefined ? (isActive ? 1 : 0) : 1,
			id
		);

		relocateImage(desktopImageId, 'banners', `banner-${id}-desktop`);
		if (mobileImageId) {
			relocateImage(mobileImageId, 'banners', `banner-${id}-mobile`);
		}

		cleanOrphanImages();
		removeEmptyDirectories(UPLOADS_ROOT);

		res.json({ message: 'Banner updated successfully' });
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.delete('/api/admin/banners/:id', (req, res) => {
	try {
		const { id } = req.params;
		const banner = db.prepare('SELECT desktopImageId, mobileImageId FROM banners WHERE id = ?').get(id);
		if (!banner) {
			return res.status(404).json({ error: 'Banner not found' });
		}
		db.prepare('DELETE FROM banners WHERE id = ?').run(id);

		// Explicitly clean up banner images if not used by any other banner or entity
		const imageUids = [banner.desktopImageId, banner.mobileImageId].filter(Boolean);
		for (const uid of imageUids) {
			const inUse = db.prepare(`
				SELECT (
					(SELECT COUNT(*) FROM banners WHERE desktopImageId = ? OR mobileImageId = ?) +
					(SELECT COUNT(*) FROM products WHERE imageId = ?) +
					(SELECT COUNT(*) FROM product_gallery WHERE imageId = ?) +
					(SELECT COUNT(*) FROM categories WHERE imageId = ?) +
					(SELECT COUNT(*) FROM layout_tiles WHERE imageId = ?)
				) as count
			`).get(uid, uid, uid, uid, uid, uid).count;

			if (inUse === 0) {
				const img = db.prepare('SELECT uid, high_res_url, thumb_url FROM images WHERE uid = ?').get(uid);
				if (img) {
					db.prepare('DELETE FROM images WHERE uid = ?').run(uid);
					safeUnlinkUploadedFile(img.high_res_url);
					safeUnlinkUploadedFile(img.thumb_url);
				}
			}
		}

		cleanOrphanImages();
		removeEmptyDirectories(UPLOADS_ROOT);

		res.json({ message: 'Banner deleted successfully' });
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.get('/api/admin/tiles', (req, res) => {
	try {
		const tiles = db.prepare(`
			SELECT t.id, t.title, t.imageId, i.thumb_url as image
			FROM layout_tiles t
			LEFT JOIN images i ON t.imageId = i.uid
			ORDER BY t.id ASC
		`).all();
		const getCats = db.prepare('SELECT categoryId FROM layout_tile_categories WHERE tileId = ?');
		tiles.forEach(t => t.categoryIds = getCats.all(t.id).map(c => c.categoryId));
		res.json(tiles);
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.put('/api/admin/tiles/:id', (req, res) => {
	try {
		const { title, imageId, categoryIds } = req.body;
		const tx = db.transaction(() => {
			db.prepare('UPDATE layout_tiles SET title = ?, imageId = ? WHERE id = ?').run(
				title, imageId || null, req.params.id
			);
			db.prepare('DELETE FROM layout_tile_categories WHERE tileId = ?').run(req.params.id);
			const insertCat = db.prepare('INSERT INTO layout_tile_categories (tileId, categoryId) VALUES (?, ?)');
			for (const catId of categoryIds || []) {
				insertCat.run(req.params.id, catId);
			}
		});
		tx();
		relocateImage(imageId, safeFolder(`tile-${req.params.id}`), 'example');
		
		cleanOrphanImages();
		removeEmptyDirectories(UPLOADS_ROOT);
		res.json({ message: 'Tile updated successfully' });
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.put('/api/admin/products/:id', (req, res) => {
	try {
		const id = req.params.id;
		const updates = req.body;
		
		if (Object.keys(updates).length === 0) {
			return res.status(400).json({ error: 'No fields provided for update' });
		}

		// Enforce price sanity regardless of which field shape is sent
		const current = db.prepare('SELECT salePrice, mrp FROM products WHERE id = ?').get(id);
		let nextPrice = current?.salePrice ?? null;
		let nextOffer = current?.mrp ?? null;
		
		const allowedColumns = {
			title: 'title',
			subtitle: 'subtitle',
			categoryId: 'categoryId',
			color: 'color',
			salePrice: 'salePrice',
			mrp: 'mrp',
			stock: 'stock',
			sold: 'sold',
			demand: 'demand',
			deadStockDays: 'deadStockDays',
			imageId: 'imageId'
		};

		const sizes = Array.isArray(updates.sizes)
			? updates.sizes
				.filter((s) => s && String(s.size ?? '').trim() !== '')
				.map((s) => ({ size: String(s.size).trim(), stock: Math.max(0, Number(s.stock) || 0) }))
			: null;
		const normalizedUpdates = { ...updates };
		if (sizes && normalizedUpdates.stock === undefined) {
			normalizedUpdates.stock = sizes.reduce((sum, s) => sum + s.stock, 0);
		}

		for (const [key, value] of Object.entries(normalizedUpdates)) {
			let dbCol = allowedColumns[key];
			if (dbCol === 'salePrice') nextPrice = value;
			if (dbCol === 'mrp') nextOffer = value;
		}
		
		if (nextPrice != null && nextOffer != null && Number(nextPrice) > Number(nextOffer)) {
			return res.status(400).json({ error: 'Sale price cannot be greater than MRP' });
		}

		// Dynamically construct SET clause
		const fields = [];
		const values = [];
		let galleryImages = null;
		
		for (const [key, value] of Object.entries(normalizedUpdates)) {
			if (key === 'galleryImages') {
				galleryImages = value;
				continue;
			}
			if (key === 'sizes') continue;

			if (!(key in allowedColumns)) continue;
			
			const dbCol = allowedColumns[key];
			fields.push(`${dbCol} = ?`);
			values.push(value);
		}

		values.push(id);

		const oldProduct = db.prepare('SELECT categoryId FROM products WHERE id = ?').get(id);

		const transaction = db.transaction(() => {
			if (fields.length > 0) {
				const query = `UPDATE products SET ${fields.join(', ')} WHERE id = ?`;
				db.prepare(query).run(...values);
			}

			if (Array.isArray(galleryImages)) {
				db.prepare('DELETE FROM product_gallery WHERE productId = ?').run(id);
				const insertGallery = db.prepare('INSERT OR IGNORE INTO product_gallery (productId, imageId, displayOrder) VALUES (?, ?, ?)');
				galleryImages.forEach((gImgId, index) => {
					if (gImgId) insertGallery.run(id, gImgId, index);
				});
			}

			if (sizes) {
				db.prepare('DELETE FROM product_sizes WHERE productId = ?').run(id);
				const insertSize = db.prepare('INSERT OR REPLACE INTO product_sizes (productId, size, stock) VALUES (?, ?, ?)');
				for (const s of sizes) insertSize.run(id, s.size, s.stock);
			}
		});
		
		transaction();

		const product = db.prepare('SELECT id, categoryId, imageId FROM products WHERE id = ?').get(id);

		// If the product moved to another category, relocate its folder tree
		if (oldProduct && oldProduct.categoryId !== product.categoryId) {
			const oldFolder = `${safeFolder(oldProduct.categoryId)}/${safeFolder(product.id)}`;
			const newFolder = `${safeFolder(product.categoryId)}/${safeFolder(product.id)}`;
			const oldDir = path.join(UPLOADS_ROOT, oldFolder);
			const newDir = path.join(UPLOADS_ROOT, newFolder);
			if (fs.existsSync(oldDir) && !fs.existsSync(newDir)) {
				fs.renameSync(oldDir, newDir);
				rewriteImageUrlsPrefix(`/assets/uploads/${oldFolder}/`, `/assets/uploads/${newFolder}/`);
			}
		}

		// Relocate any staged/new images into the product's slug folder
		relocateProductImages(product);

		
		cleanOrphanImages();
		removeEmptyDirectories(UPLOADS_ROOT);
		res.json({ message: 'Product updated successfully' });
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.post('/api/admin/products', (req, res) => {
	try {
		const { id, title, subtitle, categoryId, color, stock, rating, mrp, salePrice, imageId, galleryImages, sizes } = req.body;

		if (salePrice != null && mrp != null && Number(salePrice) > Number(mrp)) {
			return res.status(400).json({ error: 'Sale price cannot be greater than MRP' });
		}

		const cleanSizes = Array.isArray(sizes)
			? sizes
				.filter((s) => s && String(s.size ?? '').trim() !== '')
				.map((s) => ({ size: String(s.size).trim(), stock: Math.max(0, Number(s.stock) || 0) }))
			: [];
		const totalStock = cleanSizes.length > 0
			? cleanSizes.reduce((sum, s) => sum + s.stock, 0)
			: (stock !== undefined ? stock : 10);
		
		const transaction = db.transaction(() => {
			const stmt = db.prepare(`
				INSERT INTO products (id, title, subtitle, categoryId, color, stock, rating, mrp, salePrice, imageId)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			`);
			
			stmt.run(id, title, subtitle || '', categoryId, color || null, totalStock, rating || 4.5, mrp, salePrice, imageId);

			if (cleanSizes.length > 0) {
				const insertSize = db.prepare('INSERT OR REPLACE INTO product_sizes (productId, size, stock) VALUES (?, ?, ?)');
				for (const s of cleanSizes) insertSize.run(id, s.size, s.stock);
			}

			if (galleryImages && galleryImages.length > 0) {
				const insertGallery = db.prepare('INSERT INTO product_gallery (productId, imageId, displayOrder) VALUES (?, ?, ?)');
				// imageId is index 0. The rest are 1, 2, 3...
				insertGallery.run(id, imageId, 0);
				galleryImages.forEach((gImgId, index) => {
					if (gImgId !== imageId) {
						insertGallery.run(id, gImgId, index + 1);
					}
				});
			}
		});

		transaction();

		// Relocate staged uploads into the product's slug folder
		relocateProductImages(db.prepare('SELECT id, categoryId, imageId FROM products WHERE id = ?').get(id));

		res.json({ message: 'Product created successfully' });
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.delete('/api/admin/products/:id', (req, res) => {
	try {
		const id = req.params.id;
		const existing = db.prepare('SELECT id FROM products WHERE id = ?').get(id);
		if (!existing) {
			return res.status(404).json({ error: 'Product not found' });
		}

		const tx = db.transaction(() => {
			db.prepare('DELETE FROM product_gallery WHERE productId = ?').run(id);
			db.prepare('DELETE FROM product_sizes WHERE productId = ?').run(id);
			db.prepare('DELETE FROM products WHERE id = ?').run(id);
		});
		tx();

		cleanOrphanImages();
		removeEmptyDirectories(UPLOADS_ROOT);

		res.json({ message: 'Product deleted successfully' });
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.get('/api/admin/images', (req, res) => {
	try {
		const images = db.prepare('SELECT uid, high_res_url, thumb_url, alt_text, type FROM images ORDER BY uid DESC').all();
		res.json(images);
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.post('/api/admin/images/upload', upload.single('image'), async (req, res) => {
	try {
		if (!req.file) {
			return res.status(400).json({ error: 'No image file provided' });
		}

		const altText = req.body.alt_text || 'Uploaded Image';
		const imgType = req.body.type || 'general';
		const uid = 'img_' + crypto.randomBytes(8).toString('hex');
		const filename = `${uid}.webp`;

		const stagingDir = path.join(UPLOADS_ROOT, '_staging');
		ensureDir(stagingDir);
		const highresPath = path.join(stagingDir, filename);
		const thumbPath = path.join(stagingDir, `${uid}-thumb.webp`);

		// Convert to webp and save highres (max 1600x1600)
		await sharp(req.file.buffer)
			.resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
			.webp({ quality: 85 })
			.toFile(highresPath);

		// Convert to webp and save thumb (max 600x600)
		await sharp(req.file.buffer)
			.resize(600, 600, { fit: 'inside', withoutEnlargement: true })
			.webp({ quality: 75 })
			.toFile(thumbPath);

		const highresUrl = `/assets/uploads/_staging/${filename}`;
		const thumbUrl = `/assets/uploads/_staging/${uid}-thumb.webp`;

		db.prepare('INSERT INTO images (uid, high_res_url, thumb_url, alt_text, type) VALUES (?, ?, ?, ?, ?)')
		  .run(uid, highresUrl, thumbUrl, altText, imgType);

		res.json({ uid, high_res_url: highresUrl, thumb_url: thumbUrl, alt_text: altText, type: imgType });
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.delete('/api/admin/images/:uid', (req, res) => {
	try {
		const uid = req.params.uid;
		
		// Unset this image from categories and tiles first if it is set
		db.prepare("UPDATE categories SET imageId = '' WHERE imageId = ?").run(uid);
		db.prepare("UPDATE layout_tiles SET imageId = NULL WHERE imageId = ?").run(uid);

		const prodCount = db.prepare('SELECT COUNT(*) as count FROM products WHERE imageId = ?').get(uid).count;
		const galCount = db.prepare('SELECT COUNT(*) as count FROM product_gallery WHERE imageId = ?').get(uid).count;
		const tileCount = db.prepare('SELECT COUNT(*) as count FROM layout_tiles WHERE imageId = ?').get(uid).count;
		const bannerCount = db.prepare('SELECT COUNT(*) as count FROM banners WHERE desktopImageId = ? OR mobileImageId = ?').get(uid, uid).count;

		if (prodCount > 0 || galCount > 0 || tileCount > 0 || bannerCount > 0) {
			return res.status(400).json({ error: 'Cannot delete image that is currently in use by products, tiles, or banners.' });
		}

		const img = db.prepare('SELECT uid, high_res_url, thumb_url, alt_text, type FROM images WHERE uid = ?').get(uid);
		if (!img) {
			return res.status(404).json({ error: 'Image not found' });
		}

		db.prepare('DELETE FROM images WHERE uid = ?').run(uid);

		safeUnlinkUploadedFile(img.high_res_url);
		safeUnlinkUploadedFile(img.thumb_url);

		res.json({ message: 'Image deleted' });
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.get('/api/admin/raw-categories', (req, res) => {
	try {
		const categories = db.prepare('SELECT id, name, imageId FROM categories').all();
		res.json(categories);
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.post('/api/admin/categories', (req, res) => {
	try {
		const { id, name, imageId } = req.body;
		const cleanImageId = imageId ? String(imageId).trim() : '';
		db.prepare('INSERT INTO categories (id, name, imageId) VALUES (?, ?, ?)').run(id, name, cleanImageId);
		if (cleanImageId) {
			relocateImage(cleanImageId, safeFolder(id), 'example');
		}
		res.json({ message: 'Category created' });
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.put('/api/admin/categories/:id', (req, res) => {
	try {
		const { name, imageId, id: newId } = req.body;
		const oldId = req.params.id;

		const oldCat = db.prepare('SELECT id, imageId FROM categories WHERE id = ?').get(oldId);
		if (!oldCat) return res.status(404).json({ error: 'Category not found' });
		const oldImageId = oldCat?.imageId;
		const cleanImageId = imageId !== undefined ? (imageId ? String(imageId).trim() : '') : (oldImageId || '');

		// Resolve the final id: the front-end auto-generates a slug from the name,
		// so editing the name may also change the id (slug).
		const finalId = newId && newId !== oldId ? newId : oldId;

		if (finalId !== oldId) {
			const conflict = db.prepare('SELECT id FROM categories WHERE id = ?').get(finalId);
			if (conflict) {
				return res.status(400).json({ error: 'A category with this ID already exists' });
			}
			if (!/^[a-z0-9-]+$/.test(finalId)) {
				return res.status(400).json({ error: 'Category ID may only contain lowercase letters, numbers and hyphens' });
			}
		}

		const transaction = db.transaction(() => {
			if (finalId !== oldId) {
				// Insert a new row under the new id, repoint all references, then drop the old row.
				// (Doing it this way keeps the SQLite foreign-key constraints satisfied.)
				db.prepare('INSERT INTO categories (id, name, imageId) VALUES (?, ?, ?)').run(finalId, name, cleanImageId);
				db.prepare('UPDATE products SET categoryId = ? WHERE categoryId = ?').run(finalId, oldId);

				// Repoint layout tiles that reference the old category id
				db.prepare('INSERT OR IGNORE INTO layout_tile_categories (tileId, categoryId) SELECT tileId, ? FROM layout_tile_categories WHERE categoryId = ?').run(finalId, oldId);
				db.prepare('DELETE FROM layout_tile_categories WHERE categoryId = ?').run(oldId);

				db.prepare('DELETE FROM categories WHERE id = ?').run(oldId);
			} else {
				db.prepare('UPDATE categories SET name = ?, imageId = ? WHERE id = ?').run(name, cleanImageId, oldId);
			}
		});

		transaction();

		// If the slug changed, move the whole slug folder (category cover plus every
		// nested product folder) so nothing is orphaned, then point image URLs at it.
		if (finalId !== oldId) {
			const oldFolder = safeFolder(oldId);
			const newFolder = safeFolder(finalId);
			const oldDir = path.join(UPLOADS_ROOT, oldFolder);
			const newDir = path.join(UPLOADS_ROOT, newFolder);
			if (fs.existsSync(oldDir) && !fs.existsSync(newDir)) {
				fs.renameSync(oldDir, newDir);
				rewriteImageUrlsPrefix(`/assets/uploads/${oldFolder}/`, `/assets/uploads/${newFolder}/`);
			}
		}

		// If oldImageId was replaced or removed, clean it up if no longer used anywhere
		if (oldImageId && oldImageId !== cleanImageId) {
			cleanOrphanImages();
			removeEmptyDirectories(UPLOADS_ROOT);
		}

		// Move the (possibly new) cover into its slug folder
		if (cleanImageId) {
			relocateImage(cleanImageId, safeFolder(finalId), 'example');
		}

		res.json({ message: 'Category updated', id: finalId });
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

app.delete('/api/admin/categories/:id', (req, res) => {
	try {
		const count = db.prepare('SELECT COUNT(*) as count FROM products WHERE categoryId = ?').get(req.params.id);
		if (count.count > 0) {
			return res.status(400).json({ error: 'Cannot delete category with existing products.' });
		}

		const cat = db.prepare('SELECT imageId FROM categories WHERE id = ?').get(req.params.id);
		const imageId = cat?.imageId;

		db.prepare('DELETE FROM categories WHERE id = ?').run(req.params.id);

		// Clean up category image if no longer used anywhere else
		if (imageId) {
			cleanOrphanImages();
			removeEmptyDirectories(UPLOADS_ROOT);
		}

		res.json({ message: 'Category deleted' });
	} catch (err) {
		res.status(500).json({ error: err.message });
	}
});

const server = app.listen(PORT, () => {
	console.log(`Backend server running on http://localhost:${PORT}`);
});

server.on('error', (err) => {
	if (err.code === 'EADDRINUSE') {
		console.error(`\nError: port ${PORT} is already in use.`);
		console.error('Another backend instance is already running (check for a leftover terminal/`node server.js` process).');
		console.error(`Stop it first, then start again, or use a different port:\n  PORT=3001 node server.js`);
		process.exit(1);
	}
	console.error('Backend failed to start:', err);
	process.exit(1);
});