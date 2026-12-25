import Database from 'better-sqlite3';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const dbPath = process.env.DB_PATH || join(__dirname, 'oxxan.db');
const db = new Database(dbPath);

// Initialize tables
db.exec(`
	CREATE TABLE IF NOT EXISTS images (
		uid TEXT PRIMARY KEY,
		high_res_url TEXT NOT NULL,
		thumb_url TEXT NOT NULL,
		alt_text TEXT,
		type TEXT
	);

	CREATE TABLE IF NOT EXISTS categories (
		id TEXT PRIMARY KEY,
		name TEXT NOT NULL,
		imageId TEXT DEFAULT ''
	);

	CREATE TABLE IF NOT EXISTS products (
		id TEXT PRIMARY KEY,
		title TEXT NOT NULL,
		subtitle TEXT NOT NULL,
		categoryId TEXT NOT NULL,
		color TEXT,
		rating REAL NOT NULL,
		mrp REAL NOT NULL,
		salePrice REAL NOT NULL,
		imageId TEXT NOT NULL, -- Primary Image
		stock INTEGER DEFAULT 10,
		sold INTEGER DEFAULT 0,
		demand INTEGER DEFAULT 0,
		deadStockDays INTEGER,
		createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
		FOREIGN KEY(categoryId) REFERENCES categories(id),
		FOREIGN KEY(imageId) REFERENCES images(uid)
	);

	CREATE TABLE IF NOT EXISTS product_sizes (
		productId TEXT NOT NULL,
		size TEXT NOT NULL,
		stock INTEGER DEFAULT 0,
		PRIMARY KEY (productId, size),
		FOREIGN KEY(productId) REFERENCES products(id) ON DELETE CASCADE
	);

	CREATE TABLE IF NOT EXISTS product_gallery (
		productId TEXT NOT NULL,
		imageId TEXT NOT NULL,
		displayOrder INTEGER DEFAULT 0,
		PRIMARY KEY (productId, imageId),
		FOREIGN KEY(productId) REFERENCES products(id),
		FOREIGN KEY(imageId) REFERENCES images(uid)
	);

	CREATE TABLE IF NOT EXISTS layout_tiles (
		id INTEGER PRIMARY KEY CHECK (id >= 1 AND id <= 18),
		title TEXT NOT NULL,
		imageId TEXT,
		FOREIGN KEY(imageId) REFERENCES images(uid)
	);

	CREATE TABLE IF NOT EXISTS layout_tile_categories (
		tileId INTEGER NOT NULL,
		categoryId TEXT NOT NULL,
		PRIMARY KEY (tileId, categoryId),
		FOREIGN KEY(tileId) REFERENCES layout_tiles(id) ON DELETE CASCADE,
		FOREIGN KEY(categoryId) REFERENCES categories(id) ON DELETE CASCADE
	);

	CREATE TABLE IF NOT EXISTS orders (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		customerName TEXT NOT NULL,
		email TEXT NOT NULL,
		phone TEXT NOT NULL,
		address TEXT NOT NULL,
		city TEXT NOT NULL,
		state TEXT NOT NULL,
		pin TEXT NOT NULL,
		total REAL NOT NULL,
		status TEXT DEFAULT 'pending',
		createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
	);

	CREATE TABLE IF NOT EXISTS order_items (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		orderId INTEGER NOT NULL,
		productId TEXT NOT NULL,
		productName TEXT NOT NULL,
		quantity INTEGER NOT NULL,
		price REAL NOT NULL,
		size TEXT,
		FOREIGN KEY(orderId) REFERENCES orders(id) ON DELETE CASCADE
	);

	CREATE TABLE IF NOT EXISTS users (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		name TEXT NOT NULL,
		email TEXT UNIQUE NOT NULL,
		password TEXT NOT NULL,
		role TEXT DEFAULT 'user',
		createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
	);

	CREATE TABLE IF NOT EXISTS banners (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		title TEXT,
		desktopImageId TEXT NOT NULL,
		mobileImageId TEXT,
		linkUrl TEXT,
		displayOrder INTEGER DEFAULT 0,
		isActive INTEGER DEFAULT 1,
		createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
		FOREIGN KEY(desktopImageId) REFERENCES images(uid),
		FOREIGN KEY(mobileImageId) REFERENCES images(uid)
	);
	CREATE TABLE IF NOT EXISTS pending_payments (
		razorpayOrderId TEXT PRIMARY KEY,
		payload TEXT NOT NULL,
		amountPaise INTEGER NOT NULL,
		createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
	);
`);

// Safe migration for existing DBs where categories.imageId still has NOT NULL / FOREIGN KEY
try {
	const catTable = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'categories'").get();
	if (catTable?.sql && (/FOREIGN\s+KEY/i.test(catTable.sql) || /imageId\s+TEXT\s+NOT\s+NULL/i.test(catTable.sql))) {
		const fkWasOn = db.pragma('foreign_keys', { simple: true });
		db.pragma('foreign_keys = OFF');
		try {
			db.transaction(() => {
				db.exec(`
					CREATE TABLE categories_new (
						id TEXT PRIMARY KEY,
						name TEXT NOT NULL,
						imageId TEXT DEFAULT ''
					);
					INSERT INTO categories_new (id, name, imageId)
					SELECT id, name, COALESCE(imageId, '') FROM categories;
					DROP TABLE categories;
					ALTER TABLE categories_new RENAME TO categories;
				`);
			})();
		} finally {
			db.pragma(`foreign_keys = ${fkWasOn ? 'ON' : 'OFF'}`);
		}
	}
} catch (err) {
	console.error('Failed to migrate categories table:', err);
}

// Safe migration for existing DBs that predate shoe sizes
try {
	const cols = db.prepare("PRAGMA table_info(order_items)").all();
	if (!cols.some((c) => c.name === 'size')) {
		db.exec('ALTER TABLE order_items ADD COLUMN size TEXT');
	}
} catch (err) {
	// ignore
}

// Safe migrations for existing DBs that predate Razorpay payment tracking
try {
	const orderCols = db.prepare("PRAGMA table_info(orders)").all();
	if (!orderCols.some((c) => c.name === 'razorpayOrderId')) {
		db.exec('ALTER TABLE orders ADD COLUMN razorpayOrderId TEXT');
	}
	if (!orderCols.some((c) => c.name === 'razorpayPaymentId')) {
		db.exec('ALTER TABLE orders ADD COLUMN razorpayPaymentId TEXT');
	}
	if (!orderCols.some((c) => c.name === 'paymentStatus')) {
		db.exec("ALTER TABLE orders ADD COLUMN paymentStatus TEXT DEFAULT 'paid'");
	}
	db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_razorpay_order_id ON orders(razorpayOrderId) WHERE razorpayOrderId IS NOT NULL');
} catch (err) {
	// ignore
}

// Safe migrations for saved customer delivery details on user accounts
try {
	const userCols = db.prepare("PRAGMA table_info(users)").all();
	for (const col of ['phone', 'address', 'apt', 'city', 'state', 'pin']) {
		if (!userCols.some((c) => c.name === col)) {
			db.exec(`ALTER TABLE users ADD COLUMN ${col} TEXT`);
		}
	}
} catch (err) {
	// ignore
}

const LEGACY_SEED_IMAGE_UIDS = [
	'img_banner_1_desktop',
	'img_banner_1_mobile',
	'img_banner_2_desktop',
	'img_banner_2_mobile',
	'img_cat_running',
	'img_cat_training',
	'img_cat_sneakers',
	'img_cat_casual',
	'img_cat_formal',
	'img_cat_sandals',
	'img_cat_boots',
	'img_cat_kids'
];
const LEGACY_SEED_CATEGORY_IDS = ['running', 'training', 'sneakers', 'casual', 'formal', 'sandals', 'boots', 'kids'];

function removeLegacySeedData() {
	const imagePlaceholders = LEGACY_SEED_IMAGE_UIDS.map(() => '?').join(',');
	const categoryPlaceholders = LEGACY_SEED_CATEGORY_IDS.map(() => '?').join(',');

	db.transaction(() => {
		db.prepare(`DELETE FROM banners WHERE desktopImageId IN (${imagePlaceholders}) OR mobileImageId IN (${imagePlaceholders})`).run(
			...LEGACY_SEED_IMAGE_UIDS,
			...LEGACY_SEED_IMAGE_UIDS
		);
		// Only remove tile links for categories that are truly legacy seed rows (never user-created categories with the same slug!)
		db.prepare(`
			DELETE FROM layout_tile_categories
			WHERE categoryId IN (
				SELECT id FROM categories
				WHERE id IN (${categoryPlaceholders})
				  AND imageId IN (${imagePlaceholders})
				  AND id NOT IN (SELECT DISTINCT categoryId FROM products)
			)
		`).run(...LEGACY_SEED_CATEGORY_IDS, ...LEGACY_SEED_IMAGE_UIDS);
		db.prepare(`
			DELETE FROM categories
			WHERE id IN (${categoryPlaceholders})
			  AND imageId IN (${imagePlaceholders})
			  AND id NOT IN (SELECT DISTINCT categoryId FROM products)
		`).run(...LEGACY_SEED_CATEGORY_IDS, ...LEGACY_SEED_IMAGE_UIDS);
		db.prepare(`
			UPDATE layout_tiles
			SET title = 'Tile ' || id, imageId = NULL
			WHERE imageId IN (${imagePlaceholders})
		`).run(...LEGACY_SEED_IMAGE_UIDS);
		db.prepare(`
			DELETE FROM images
			WHERE uid IN (${imagePlaceholders})
			  AND uid NOT IN (SELECT imageId FROM products WHERE imageId IS NOT NULL)
			  AND uid NOT IN (SELECT imageId FROM product_gallery)
			  AND uid NOT IN (SELECT imageId FROM categories)
			  AND uid NOT IN (SELECT imageId FROM layout_tiles WHERE imageId IS NOT NULL)
			  AND uid NOT IN (SELECT desktopImageId FROM banners)
			  AND uid NOT IN (SELECT mobileImageId FROM banners WHERE mobileImageId IS NOT NULL)
		`).run(...LEGACY_SEED_IMAGE_UIDS);
	})();
}

// Ensure the 18 layout tile slots exist; banners, categories, and images
// are managed entirely from the admin app/backend.
function seedData() {
	removeLegacySeedData();

	const tileCount = db.prepare('SELECT COUNT(*) as count FROM layout_tiles').get();
	if (tileCount.count < 18) {
		const insertTile = db.prepare('INSERT OR IGNORE INTO layout_tiles (id, title, imageId) VALUES (?, ?, NULL)');
		for (let i = 1; i <= 18; i++) {
			insertTile.run(i, `Tile ${i}`);
		}
	}
}

seedData();

export default db;
