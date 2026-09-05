import { env as testEnv } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import samples from './fixtures/subscription-route-samples.json';
import { destinationForRouteFromUrl } from '../src/streaming/providerCatalog';
import { providerRouteFromDatabase } from '../src/streaming/providerRoutes';
import { resolveStreamingLink } from '../src/streaming/streamingLinkResolver';
import type { Env } from '../src/shared/types';
import type { SubscriptionRoute } from '../src/streaming/subscriptionRoutes';
import {
	resetStreamingDatabase,
	seedProviderRoute,
} from './streamingTestHelpers';

const env = {
	DB: testEnv.DB,
	TMDB_API_KEY: 'mock',
	STREAMING_AVAILABILITY_API_KEY: 'mock',
} as Env;
const claim = (value: string) => ({
	rank: 'normal',
	mainsnak: { snaktype: 'value', datavalue: { value } },
});
const request = (
	providerId: number,
	tmdbId = 938614,
	monetizationType: 'flatrate' | 'rent' = 'flatrate',
) => ({ tmdbId, providerId, region: 'US', monetizationType });

const routes = [
	[526, 'AMC+', 'amc', 'direct', 'https://www.amcplus.com/'],
	[528, 'AMC+', 'prime', 'prime_video_channels', 'https://www.amazon.com/gp/video/storefront/'],
	[1854, 'AMC+', 'apple', 'apple_tv_channels', 'https://tv.apple.com/'],
	[635, 'AMC+', 'roku', 'roku_channels', 'https://therokuchannel.roku.com/'],
	[43, 'STARZ', 'starz', 'direct', 'https://www.starz.com/'],
	[1794, 'STARZ', 'prime', 'prime_video_channels', 'https://www.amazon.com/gp/video/storefront/'],
	[1855, 'STARZ', 'apple', 'apple_tv_channels', 'https://tv.apple.com/'],
	[634, 'STARZ', 'roku', 'roku_channels', 'https://therokuchannel.roku.com/'],
	[15, 'Hulu', 'hulu', 'direct', 'https://www.hulu.com/'],
] as const;

beforeEach(async () => {
	await resetStreamingDatabase();
	for (const [providerId, providerName, playbackPlatform, subscriptionCategory, officialHomepageUrl] of routes) {
		await seedProviderRoute({
			providerId,
			providerName,
			playbackPlatform,
			subscriptionCategory,
			officialHomepageUrl,
		});
	}
});

afterEach(() => vi.restoreAllMocks());

function upstreams(
	tmdbId = 938614,
	body: unknown = samples[0],
	claims: Record<string, unknown> = {},
) {
	return vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
		const url = new URL(String(input));
		if (url.hostname === 'api.themoviedb.org') {
			return Response.json({ id: tmdbId, wikidata_id: 'Q1' });
		}
		if (url.hostname === 'www.wikidata.org') {
			return Response.json({
				entities: {
					Q1: {
						claims: {
							P4947: [claim(String(tmdbId))],
							...claims,
						},
					},
				},
			});
		}
		if (url.hostname === 'api.movieofthenight.com') {
			return Response.json(body);
		}
		throw new Error('Unexpected upstream');
	});
}

describe('subscription route identities and platform resolution', () => {
	it('reads distinct direct and channel routes from the D1 provider catalog', async () => {
		expect(await providerRouteFromDatabase(env, 526, 'US')).toMatchObject({
			subscriptionCategory: 'direct',
			playbackPlatform: 'amc',
		});
		expect(await providerRouteFromDatabase(env, 528, 'US')).toMatchObject({
			subscriptionCategory: 'prime_video_channels',
			playbackPlatform: 'prime',
		});
		expect(await providerRouteFromDatabase(env, 1794, 'US')).toMatchObject({
			addonIds: ['starzSub'],
			playbackPlatform: 'prime',
		});
		expect(await providerRouteFromDatabase(env, 1854, 'US')).toMatchObject({
			addonIds: ['tvs.sbd.1000383'],
			playbackPlatform: 'apple',
		});
	});

	it.each([
		[938614, 526, 'amc'],
		[938614, 528, 'prime'],
		[938614, 1854, 'apple'],
		[938614, 635, 'roku'],
		[936075, 43, 'starz'],
		[936075, 1794, 'prime'],
		[936075, 1855, 'apple'],
		[936075, 634, 'roku'],
	])(
		'resolves movie %s provider route %s on %s',
		async (tmdbId, providerId, platform) => {
			const body = samples.find(
				sample => sample.tmdbId === `movie/${tmdbId}`,
			)!;
			const fetchSpy = upstreams(tmdbId, body);
			const result = await resolveStreamingLink(
				env,
				request(providerId, tmdbId),
			);
			expect(result).toMatchObject({
				resolved: true,
				providerId,
				playbackPlatform: platform,
				provider: platform,
				source: 'streaming-availability',
			});
			fetchSpy.mockClear();
			expect(
				await resolveStreamingLink(env, request(providerId, tmdbId)),
			).toMatchObject({ cacheHit: true });
			expect(fetchSpy).not.toHaveBeenCalled();
		},
	);

	it('stores direct, Prime, Apple, and Roku offers separately while reusing one API response', async () => {
		const fetchSpy = upstreams();
		for (const providerId of [526, 528, 1854, 635]) {
			expect(
				await resolveStreamingLink(env, request(providerId)),
			).toMatchObject({ resolved: true, providerId });
		}
		expect(
			fetchSpy.mock.calls.filter(([url]) =>
				String(url).includes('api.movieofthenight.com'),
			),
		).toHaveLength(1);
		const saved = await testEnv.DB.prepare(
			`SELECT tmdb_provider_id, playback_platform
			 FROM movie_streaming_offer_links
			 WHERE tmdb_provider_id IN (526, 528, 1854, 635)
			 ORDER BY tmdb_provider_id`,
		).all();
		expect(saved.results).toEqual([
			{ tmdb_provider_id: 526, playback_platform: 'amc' },
			{ tmdb_provider_id: 528, playback_platform: 'prime' },
			{ tmdb_provider_id: 635, playback_platform: 'roku' },
			{ tmdb_provider_id: 1854, playback_platform: 'apple' },
		]);
	});

	it('uses Prime identifiers for AMC+ through Prime and never the standalone AMC+ identifier', async () => {
		const fetchSpy = upstreams(938614, {}, {
			P8055: [claim('B012345678')],
			P953: [claim('https://www.amcplus.com/movies/late-night-with-the-devil--1067652')],
		});
		expect(await resolveStreamingLink(env, request(528))).toMatchObject({
			resolved: true,
			providerId: 528,
			playbackPlatform: 'prime',
			source: 'wikidata',
			webUrl: 'https://www.primevideo.com/detail/B012345678',
		});
		expect(fetchSpy).toHaveBeenCalledTimes(2);
	});

	it('does not substitute base Prime, a rental, another channel, or another country', async () => {
		const link = 'https://www.amazon.com/gp/video/detail/B012345678';
		upstreams(938614, {
			showType: 'movie',
			tmdbId: 'movie/938614',
			streamingOptions: {
				us: [
					{ service: { id: 'prime' }, type: 'subscription', link },
					{ service: { id: 'prime' }, type: 'rent', link },
					{ service: { id: 'prime' }, type: 'addon', addon: { id: 'starzSub' }, link },
				],
				ca: [{ service: { id: 'prime' }, type: 'addon', addon: { id: 'amcplus' }, link }],
			},
		});
		expect(await resolveStreamingLink(env, request(528))).toMatchObject({
			resolved: true,
			source: 'provider-homepage',
			fallbackReason: 'no_match',
		});
		expect(await resolveStreamingLink(env, request(1794))).toMatchObject({
			resolved: true,
			playbackPlatform: 'prime',
		});
	});

	it('preserves the Apple channel selector and refuses store rentals or another channel', async () => {
		upstreams();
		const result = await resolveStreamingLink(env, request(1854));
		expect(result).toMatchObject({ destinationType: 'exact' });
		if (!result.resolved || result.destinationType !== 'exact') return;
		expect(new URL(result.webUrl).searchParams.get('playableId')).toBe(
			'tvs.sbd.1000383:AMCNFL0000013474',
		);
		const route = (await providerRouteFromDatabase(env, 1854, 'US'))!;
		expect(destinationForRouteFromUrl(route, result.webUrl.replace('1000383', '9001'))).toBeNull();
		expect(destinationForRouteFromUrl(route, result.webUrl.replace('1000383', '1000231'))).toBeNull();
		expect(destinationForRouteFromUrl(route, result.webUrl.split('?')[0])).toBeNull();
	});

	it('keeps subscription and rental destinations separate for the same provider', async () => {
		upstreams();
		await resolveStreamingLink(env, request(528));
		await resolveStreamingLink(env, request(528, 938614, 'rent'));
		const rows = await testEnv.DB.prepare(
			`SELECT monetization_type, provider_content_id
			 FROM movie_streaming_offer_links
			 WHERE tmdb_id = 938614 AND tmdb_provider_id = 528
			 ORDER BY monetization_type`,
		).all();
		expect(rows.results).toEqual([
			{ monetization_type: 'flatrate', provider_content_id: '0NYJVVVAGM57ZC561VK0R657IV' },
			{ monetization_type: 'rent', provider_content_id: '0NYJVVVAGM57ZC561VK0R657IV' },
		]);
	});

	it('supports an explicit Hulu-through-Disney route without changing Hulu direct', async () => {
		const mockId = 999001;
		const route: SubscriptionRoute = {
			tmdbProviderId: mockId,
			providerKey: `tmdb_${mockId}`,
			displayServiceName: 'Hulu',
			subscriptionCategory: 'disney_plus',
			playbackPlatform: 'disney',
			officialHomepageUrl: 'https://www.disneyplus.com/',
			addonIds: ['hulu'],
		};
		const fetchSpy = upstreams();
		expect(await resolveStreamingLink(env, request(mockId))).toMatchObject({
			resolved: false,
			reason: 'unsupported_provider',
		});
		expect(fetchSpy).not.toHaveBeenCalled();
		expect(await resolveStreamingLink(env, request(mockId), route)).toMatchObject({
			resolved: true,
			providerId: mockId,
			playbackPlatform: 'disney',
			subscriptionCategory: 'disney_plus',
		});
		expect(await resolveStreamingLink(env, request(15))).toMatchObject({
			resolved: true,
			playbackPlatform: 'hulu',
			subscriptionCategory: 'direct',
		});
	});
});
