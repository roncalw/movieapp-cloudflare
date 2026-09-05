import type { Env } from '../shared/types';
import { adapterForRoute } from '../streaming/providerCatalog';
import {
	providerCatalogFromDatabase,
	providerRouteFromDatabase,
	validateProviderCatalogUpdate,
} from '../streaming/providerRoutes';

export class StreamingProviderValidationError extends Error {}

function parseRegion(url: URL): string {
	if ([...url.searchParams.keys()].some(name => name !== 'region')) {
		throw new StreamingProviderValidationError('Only region is supported.');
	}
	if (url.searchParams.getAll('region').length !== 1) {
		throw new StreamingProviderValidationError('region must be provided exactly once.');
	}
	const region = url.searchParams.get('region')!.toUpperCase();
	if (!/^[A-Z]{2}$/.test(region)) {
		throw new StreamingProviderValidationError('region must be a two-letter country code.');
	}
	return region;
}

export async function getStreamingProvidersResponse(
	url: URL,
	env: Env,
): Promise<Response> {
	try {
		const region = parseRegion(url);
		const providers = (await providerCatalogFromDatabase(env, region)).map(route => ({
			tmdbProviderId: route.tmdbProviderId,
			providerName: route.providerName,
			providerKey: route.providerKey,
			displayServiceName: route.displayServiceName,
			subscriptionCategory: route.subscriptionCategory,
			playbackPlatform: route.playbackPlatform,
			officialHomepageUrl: route.officialHomepageUrl,
			launchAvailable: Boolean(route.officialHomepageUrl),
		}));
		return Response.json(
			{ region, providers },
			{
				headers: {
					'Cache-Control': 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400',
					'CDN-Cache-Control': 'public, max-age=3600',
					'Cloudflare-CDN-Cache-Control': 'public, max-age=3600',
				},
			},
		);
	} catch (error) {
		if (error instanceof StreamingProviderValidationError) {
			return Response.json({ error: error.message }, { status: 400 });
		}
		console.error('Streaming provider catalog lookup failed.');
		return Response.json({ error: 'Streaming provider catalog is temporarily unavailable.' }, { status: 503 });
	}
}

export async function updateStreamingProviderResponse(
	request: Request,
	env: Env,
): Promise<Response> {
	try {
		const update = validateProviderCatalogUpdate(await request.json());
		const result = await env.DB.prepare(
			`UPDATE tmdb_watch_provider_lookup
			 SET display_service_name = ?,
			     subscription_category = ?,
			     playback_platform = ?,
			     official_homepage_url = ?,
			     routing_updated_at = CURRENT_TIMESTAMP
			 WHERE region = ? AND provider_id = ?`,
		)
			.bind(
				update.displayServiceName,
				update.subscriptionCategory,
				update.playbackPlatform,
				update.officialHomepageUrl,
				update.region,
				update.providerId,
			)
			.run();
		if (result.meta.changes !== 1) {
			return Response.json(
				{ error: 'The TMDB provider record does not exist.' },
				{ status: 404 },
			);
		}
		const provider = await providerRouteFromDatabase(
			env,
			update.providerId,
			update.region,
		);
		return Response.json({ updated: true, provider });
	} catch (error) {
		const message = error instanceof Error ? error.message : 'Provider update failed.';
		return Response.json({ error: message }, { status: 400 });
	}
}
