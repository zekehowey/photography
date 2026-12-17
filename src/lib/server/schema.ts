import { env } from 'cloudflare:workers';

/**
 * The database schema, applied automatically on the first request after a
 * deploy. To change the schema, append a new entry; never edit an old one.
 *
 * Each migration runs in a single D1 batch (a transaction) together with the
 * row that records it, so it is applied exactly once even if two Workers
 * start at the same moment.
 */
const MIGRATIONS: string[][] = [
	[
		`CREATE TABLE IF NOT EXISTS photos (
			id TEXT PRIMARY KEY,
			width INTEGER NOT NULL,
			height INTEGER NOT NULL,
			color TEXT NOT NULL DEFAULT '#888888',
			ext TEXT NOT NULL,
			created_at INTEGER NOT NULL
		)`,
		`CREATE INDEX IF NOT EXISTS photos_created_at ON photos (created_at DESC)`,
		`CREATE TABLE IF NOT EXISTS tags (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			category TEXT NOT NULL,
			name TEXT NOT NULL,
			slug TEXT NOT NULL,
			UNIQUE (category, slug)
		)`,
		`CREATE TABLE IF NOT EXISTS photo_tags (
			photo_id TEXT NOT NULL REFERENCES photos (id) ON DELETE CASCADE,
			tag_id INTEGER NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
			PRIMARY KEY (photo_id, tag_id)
		)`,
		`CREATE INDEX IF NOT EXISTS photo_tags_tag_id ON photo_tags (tag_id)`
	],
	// 2: colour analysis (JSON, see #lib/color.ts)
	[`ALTER TABLE photos ADD COLUMN palette TEXT`],
	// 3: photos only signed-in visitors can see
	[`ALTER TABLE photos ADD COLUMN private INTEGER NOT NULL DEFAULT 0`],
	// 4: bumped whenever a photo's images are replaced (e.g. re-cropped)
	[`ALTER TABLE photos ADD COLUMN version INTEGER NOT NULL DEFAULT 0`],
	// 5: the web page a photo was collected from (via the browser extension)
	[`ALTER TABLE photos ADD COLUMN source_url TEXT`]
];

let ready: Promise<void> | null = null;

/** Resolves once the schema is current. Cheap after the first call in an isolate. */
export function ensureSchema(): Promise<void> {
	ready ??= migrate().catch((e) => {
		ready = null; // retry on the next request
		throw e;
	});
	return ready;
}

async function migrate(): Promise<void> {
	await env.DB.prepare(
		'CREATE TABLE IF NOT EXISTS _schema (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL)'
	).run();
	const row = await env.DB.prepare('SELECT MAX(version) AS v FROM _schema').first<{
		v: number | null;
	}>();
	const current = row?.v ?? 0;

	for (let version = current + 1; version <= MIGRATIONS.length; version++) {
		try {
			await env.DB.batch([
				...MIGRATIONS[version - 1].map((sql) => env.DB.prepare(sql)),
				env.DB.prepare('INSERT INTO _schema (version, applied_at) VALUES (?, ?)').bind(
					version,
					Date.now()
				)
			]);
		} catch (e) {
			// Another Worker applied this version first; its whole batch committed.
			const applied = await env.DB.prepare('SELECT 1 FROM _schema WHERE version = ?')
				.bind(version)
				.first();
			if (!applied) throw e;
		}
	}
}
