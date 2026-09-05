import type { Env } from '../shared/types';
import {
	movieNightAddonIdsForProviderId,
	type SubscriptionCategory,
	type SubscriptionRoute,
} from './subscriptionRoutes';

type ProviderRouteRow = {
	provider_id: number;
	provider_name: string;
	display_service_name: string | null;
	subscription_category: string | null;
	playback_platform: string | null;
	official_homepage_url: string | null;
};

export type ProviderCatalogEntry = SubscriptionRoute & {
	providerName: string;
};

const categories = new Set<SubscriptionCategory>([
	'direct',
	'prime_video_channels',
	'disney_plus',
	'apple_tv_channels',
	'roku_channels',
]);

function safeHomepage(value: string | null): string | null {
	if (!value || value.length > 2048 || /[\s\\]/.test(value)) return null;
	try {
		const url = new URL(value);
		return url.protocol === 'https:' && !url.username && !url.password && !url.port
			? url.href
			: null;
	} catch {
		return null;
	}
}

function routeFromRow(row: ProviderRouteRow): ProviderCatalogEntry {
	const category = categories.has(row.subscription_category as SubscriptionCategory)
		? (row.subscription_category as SubscriptionCategory)
		: 'direct';
	const playbackPlatform =
		typeof row.playback_platform === 'string' &&
		/^[a-z][a-z0-9_]{0,63}$/.test(row.playback_platform)
			? row.playback_platform
			: null;
	return {
		tmdbProviderId: row.provider_id,
		providerKey: `tmdb_${row.provider_id}`,
		providerName: row.provider_name,
		displayServiceName: row.display_service_name?.trim() || row.provider_name,
		subscriptionCategory: category,
		playbackPlatform,
		officialHomepageUrl: safeHomepage(row.official_homepage_url),
		addonIds: movieNightAddonIdsForProviderId(row.provider_id),
	};
}

const routeColumns = `
	provider_id,
	provider_name,
	display_service_name,
	subscription_category,
	playback_platform,
	official_homepage_url`;

export async function providerRouteFromDatabase(
	env: Env,
	providerId: number,
	region: string,
): Promise<ProviderCatalogEntry | null> {
	const row = await env.DB.prepare(
		`SELECT ${routeColumns}
		 FROM tmdb_watch_provider_lookup
		 WHERE region = ? AND provider_id = ?`,
	)
		.bind(region, providerId)
		.first<ProviderRouteRow>();
	return row ? routeFromRow(row) : null;
}

export async function providerCatalogFromDatabase(
	env: Env,
	region: string,
): Promise<ProviderCatalogEntry[]> {
	const rows = await env.DB.prepare(
		`SELECT ${routeColumns}
		 FROM tmdb_watch_provider_lookup
		 WHERE region = ?
		 ORDER BY COALESCE(display_priority, 2147483647), provider_name, provider_id`,
	)
		.bind(region)
		.all<ProviderRouteRow>();
	return rows.results.map(routeFromRow);
}

export function validateProviderCatalogUpdate(value: unknown) {
	if (!value || typeof value !== 'object' || Array.isArray(value)) {
		throw new Error('The request body must be one provider object.');
	}
	const input = value as Record<string, unknown>;
	const allowed = new Set([
		'region',
		'providerId',
		'displayServiceName',
		'subscriptionCategory',
		'playbackPlatform',
		'officialHomepageUrl',
	]);
	if (Object.keys(input).some(key => !allowed.has(key))) {
		throw new Error('The request contains an unsupported provider field.');
	}
	const region = typeof input.region === 'string' ? input.region.toUpperCase() : '';
	if (!/^[A-Z]{2}$/.test(region)) throw new Error('region must be a two-letter country code.');
	const providerId = input.providerId;
	if (!Number.isSafeInteger(providerId) || Number(providerId) <= 0) {
		throw new Error('providerId must be a positive integer.');
	}
	const displayServiceName = input.displayServiceName;
	if (
		typeof displayServiceName !== 'string' ||
		displayServiceName.trim().length === 0 ||
		displayServiceName.length > 100
	) {
		throw new Error('displayServiceName must contain 1 to 100 characters.');
	}
	const subscriptionCategory = input.subscriptionCategory;
	if (!categories.has(subscriptionCategory as SubscriptionCategory)) {
		throw new Error('subscriptionCategory is not recognized.');
	}
	const playbackPlatform = input.playbackPlatform;
	if (
		typeof playbackPlatform !== 'string' ||
		!/^[a-z][a-z0-9_]{0,63}$/.test(playbackPlatform)
	) {
		throw new Error('playbackPlatform must be a lowercase platform key.');
	}
	const officialHomepageUrl = input.officialHomepageUrl;
	if (typeof officialHomepageUrl !== 'string' || !safeHomepage(officialHomepageUrl)) {
		throw new Error('officialHomepageUrl must be a safe HTTPS URL.');
	}
	return {
		region,
		providerId: Number(providerId),
		displayServiceName: displayServiceName.trim(),
		subscriptionCategory: subscriptionCategory as SubscriptionCategory,
		playbackPlatform,
		officialHomepageUrl: safeHomepage(officialHomepageUrl)!,
	};
}
