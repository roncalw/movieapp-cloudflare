import { env as testEnv } from 'cloudflare:test';
import lookupMigration from '../migrations/0018_add_tmdb_lookup_tables.sql?raw';
import legacyMigration from '../migrations/0029_add_streaming_link_resolver.sql?raw';
import routeMigration from '../migrations/0030_add_subscription_route_links.sql?raw';
import catalogMigration from '../migrations/0035_add_provider_routing_catalog.sql?raw';
import catalogCompletionMigration from '../migrations/0036_complete_us_provider_routing_catalog.sql?raw';
import pijamaProviderMigration from '../migrations/0037_add_pijama_films_provider_route.sql?raw';
import type {
	PlaybackPlatform,
	SubscriptionCategory,
} from '../src/streaming/subscriptionRoutes';

const resetTables = [
	'movie_streaming_offer_links',
	'movie_streaming_route_links',
	'movie_streaming_links',
	'streaming_link_candidates',
	'streaming_link_lookups',
	'streaming_api_budget',
	'tmdb_watch_provider_lookup',
];

function statements(sql: string) {
	return sql
		.replace(/^--.*$/gm, '')
		.split(';')
		.map(value => value.trim())
		.filter(Boolean);
}

/** Build the real streaming tables in an isolated test database. */
export async function resetStreamingDatabase() {
	await testEnv.DB.batch(
		resetTables.map(table =>
			testEnv.DB.prepare(`DROP TABLE IF EXISTS ${table}`),
		),
	);
	const sql = statements(
		[
			lookupMigration,
			legacyMigration,
			routeMigration,
			catalogMigration,
			catalogCompletionMigration,
			pijamaProviderMigration,
		].join('\n'),
	);
	for (let index = 0; index < sql.length; index += 50) {
		await testEnv.DB.batch(
			sql.slice(index, index + 50).map(statement =>
				testEnv.DB.prepare(statement),
			),
		);
	}
}

export async function seedProviderRoute({
	providerId,
	providerName,
	playbackPlatform,
	subscriptionCategory = 'direct',
	officialHomepageUrl = null,
	region = 'US',
}: {
	providerId: number;
	providerName: string;
	playbackPlatform: PlaybackPlatform | null;
	subscriptionCategory?: SubscriptionCategory;
	officialHomepageUrl?: string | null;
	region?: string;
}) {
	await testEnv.DB.prepare(
		`INSERT INTO tmdb_watch_provider_lookup (
			region, provider_id, provider_name, logo_path, display_priority,
			last_refreshed_at, created_at, updated_at, display_service_name,
			subscription_category, playback_platform, official_homepage_url,
			routing_updated_at
		) VALUES (?, ?, ?, NULL, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP,
			CURRENT_TIMESTAMP, ?, ?, ?, ?, CURRENT_TIMESTAMP)
		ON CONFLICT(region, provider_id) DO UPDATE SET
			provider_name = excluded.provider_name,
			display_priority = excluded.display_priority,
			updated_at = CURRENT_TIMESTAMP,
			display_service_name = excluded.display_service_name,
			subscription_category = excluded.subscription_category,
			playback_platform = excluded.playback_platform,
			official_homepage_url = excluded.official_homepage_url,
			routing_updated_at = CURRENT_TIMESTAMP`,
	)
		.bind(
			region,
			providerId,
			providerName,
			providerId,
			providerName,
			subscriptionCategory,
			playbackPlatform,
			officialHomepageUrl,
		)
		.run();
}
