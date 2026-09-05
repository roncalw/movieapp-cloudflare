import { env as testEnv } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import samples from './fixtures/streaming-provider-samples.json';
import { handleFetch } from '../src/httpRouting/httpRoutes';
import {
	adapterForRoute,
	destinationFromUrl,
	providerAdapters,
} from '../src/streaming/providerCatalog';
import { providerLinkFromWikidata } from '../src/streaming/providerAdapters';
import {
	providerCatalogFromDatabase,
	providerRouteFromDatabase,
} from '../src/streaming/providerRoutes';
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
	ADMIN_IMPORT_TOKEN: 'test-admin-token',
} as Env;
const claim = (value: string) => ({
	rank: 'normal',
	mainsnak: { snaktype: 'value', datavalue: { value } },
});
const scenarios = [
	[8, 756999, 'netflix', 'Netflix', 'https://www.netflix.com/'],
	[15, 24428, 'hulu', 'Hulu', 'https://www.hulu.com/'],
	[9, 687163, 'prime', 'Amazon Prime Video', 'https://www.amazon.com/gp/video/storefront/'],
	[1899, 155, 'max', 'Max', 'https://www.max.com/'],
	[337, 862, 'disney', 'Disney+', 'https://www.disneyplus.com/'],
	[350, 911430, 'apple', 'Apple TV+', 'https://tv.apple.com/'],
	[387, 49018, 'peacock', 'Peacock', 'https://www.peacocktv.com/'],
	[526, 938614, 'amc', 'AMC+', 'https://www.amcplus.com/'],
	[531, 361743, 'paramount', 'Paramount+', 'https://www.paramountplus.com/'],
] as const;

beforeEach(async () => {
	await resetStreamingDatabase();
	for (const [providerId, , playbackPlatform, providerName, officialHomepageUrl] of scenarios) {
		await seedProviderRoute({
			providerId,
			providerName,
			playbackPlatform,
			officialHomepageUrl,
		});
	}
	await seedProviderRoute({
		providerId: 192,
		providerName: 'YouTube',
		playbackPlatform: 'youtube',
		officialHomepageUrl: 'https://www.youtube.com/',
	});
	await seedProviderRoute({
		providerId: 257,
		providerName: 'fuboTV',
		playbackPlatform: 'fubo',
		officialHomepageUrl: 'https://www.fubo.tv/',
	});
});

afterEach(() => vi.restoreAllMocks());

function upstreams(tmdbId: number, body: unknown) {
	return vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
		const url = new URL(String(input));
		if (url.hostname === 'api.themoviedb.org') {
			return Response.json({ id: tmdbId, wikidata_id: 'Q1' });
		}
		if (url.hostname === 'www.wikidata.org') {
			return Response.json({
				entities: {
					Q1: { claims: { P4947: [claim(String(tmdbId))] } },
				},
			});
		}
		if (url.hostname === 'api.movieofthenight.com') {
			return Response.json(body);
		}
		throw new Error('Unexpected upstream');
	});
}

const route = (
	tmdbProviderId: number,
	playbackPlatform: string,
): SubscriptionRoute => ({
	tmdbProviderId,
	providerKey: `tmdb_${tmdbProviderId}`,
	displayServiceName: playbackPlatform,
	subscriptionCategory: 'direct',
	playbackPlatform,
	officialHomepageUrl: null,
	addonIds: [],
});

describe('D1 provider catalog', () => {
	it('returns provider routing and official homepages through the public endpoint', async () => {
		const response = await handleFetch(
			new Request('https://example.com/streaming-providers?region=US'),
			env,
		);
		expect(response.status).toBe(200);
		const body = (await response.json()) as {
			providers: Array<Record<string, unknown>>;
		};
		expect(body.providers.every(provider => provider.launchAvailable)).toBe(true);
		expect(
			body.providers.find(provider => provider.tmdbProviderId === 2736),
		).toMatchObject({
			providerName: 'Brew',
			officialHomepageUrl: 'https://www.brew.tv/',
			launchAvailable: true,
		});
		expect(
			body.providers.find(provider => provider.tmdbProviderId === 2765),
		).toMatchObject({
			providerName: 'Pijama Films',
			officialHomepageUrl: 'https://pijamafilms.com/',
			launchAvailable: true,
		});
		expect(
			body.providers.find(provider => provider.tmdbProviderId === 257),
		).toMatchObject({
			providerName: 'fuboTV',
			officialHomepageUrl: 'https://www.fubo.tv/',
			launchAvailable: true,
		});
	});

	it('uses the authenticated admin endpoint only as a manual update mechanism', async () => {
		const body = JSON.stringify({
			region: 'US',
			providerId: 257,
			displayServiceName: 'Fubo',
			subscriptionCategory: 'direct',
			playbackPlatform: 'fubo',
			officialHomepageUrl: 'https://www.fubo.tv/welcome',
		});
		const url = 'https://example.com/admin/streaming-providers';
		expect(
			(
				await handleFetch(
					new Request(url, { method: 'POST', body }),
					env,
				)
			).status,
		).toBe(401);
		const response = await handleFetch(
			new Request(url, {
				method: 'POST',
				body,
				headers: { authorization: 'Bearer test-admin-token' },
			}),
			env,
		);
		expect(response.status).toBe(200);
		expect(await providerRouteFromDatabase(env, 257, 'US')).toMatchObject({
			displayServiceName: 'Fubo',
			officialHomepageUrl: 'https://www.fubo.tv/welcome',
		});
		expect(
			(
				await handleFetch(
					new Request(url, {
						method: 'POST',
						body: JSON.stringify({
							...JSON.parse(body),
							officialHomepageUrl: null,
						}),
						headers: { authorization: 'Bearer test-admin-token' },
					}),
					env,
				)
			).status,
		).toBe(400);
	});

	it('leaves new TMDB rows visible but unavailable until manually configured', async () => {
		await seedProviderRoute({
			providerId: 9999,
			providerName: 'New Provider',
			playbackPlatform: null,
		});
		const catalog = await providerCatalogFromDatabase(env, 'US');
		expect(catalog.find(provider => provider.tmdbProviderId === 9999)).toMatchObject({
			displayServiceName: 'New Provider',
			playbackPlatform: null,
			officialHomepageUrl: null,
		});
		const response = await handleFetch(
			new Request('https://example.com/streaming-providers?region=US'),
			env,
		);
		expect(
			((await response.json()) as { providers: Array<Record<string, unknown>> })
				.providers.find(provider => provider.tmdbProviderId === 9999),
		).toMatchObject({ launchAvailable: false });
	});
});

describe('provider destination resolution', () => {
	it.each([
		[11, 'mubi', 'https://mubi.com/films/the-substance', 'the-substance'],
		[151, 'britbox', 'https://www.britbox.com/us/movie/Persuasion_(1995)_b008y47m', 'Persuasion_(1995)_b008y47m'],
		[190, 'curiosity', 'https://curiositystream.com/title/video/1604', '1604'],
		[520, 'discovery', 'https://www.discoveryplus.com/movies/lily-topples-the-world/b8a1255c-2afa-4cad-a40e-9419d95de045', 'b8a1255c-2afa-4cad-a40e-9419d95de045'],
		[300, 'plutotv', 'https://pluto.tv/us/movies/6a91e49ae530723cda87c670/', '6a91e49ae530723cda87c670'],
		[73, 'tubi', 'https://tubitv.com/movies/100025752/jumanji-welcome-to-the-jungle', '100025752'],
		[283, 'crunchyroll', 'https://www.crunchyroll.com/watch/GJWU10ZNK/movie', 'GJWU10ZNK'],
		[258, 'criterion', 'https://www.criterionchannel.com/videos/videoheaven', 'videoheaven'],
	] as const)(
		'accepts provider %s exact-title URLs from %s',
		(providerId, playbackPlatform, url, providerContentId) => {
			expect(adapterForRoute(route(providerId, playbackPlatform))?.provider).toBe(
				playbackPlatform,
			);
			expect(destinationFromUrl(playbackPlatform, url)).toMatchObject({
				providerContentId,
			});
		},
	);

	it('returns a D1 homepage without spending an exact-lookup API request', async () => {
		const fetchSpy = vi.spyOn(globalThis, 'fetch');
		expect(
			await resolveStreamingLink(env, {
				tmdbId: 938614,
				providerId: 257,
				region: 'US',
				monetizationType: 'flatrate',
			}),
		).toMatchObject({
			resolved: true,
			destinationType: 'provider_homepage',
			webUrl: 'https://www.fubo.tv/',
		});
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it.each(scenarios)(
		'resolves provider %s from the captured API sample for movie %s, then uses D1',
		async (providerId, tmdbId, playbackPlatform) => {
			const sample = samples.find(
				show => show.tmdbId === `movie/${tmdbId}`,
			)!;
			const fetchSpy = upstreams(tmdbId, sample);
			const request = {
				tmdbId,
				providerId,
				region: 'US',
				monetizationType: 'flatrate' as const,
			};
			expect(await resolveStreamingLink(env, request)).toMatchObject({
				resolved: true,
				provider: playbackPlatform,
				destinationType: 'exact',
				source: 'streaming-availability',
				cacheHit: false,
			});
			fetchSpy.mockClear();
			expect(await resolveStreamingLink(env, request)).toMatchObject({
				resolved: true,
				cacheHit: true,
			});
			expect(fetchSpy).not.toHaveBeenCalled();
		},
	);

	it('never treats a YouTube trailer ID as a movie destination', async () => {
		const adapter = adapterForRoute(route(192, 'youtube'))!;
		expect(
			providerLinkFromWikidata(
				{
					entities: {
						Q1: { claims: { P1651: [claim('dQw4w9WgXcQ')] } },
					},
				},
				'Q1',
				557950,
				adapter,
			),
		).toBeNull();
	});

	it('rejects lookalike domains, credentials, and unrelated schemes', () => {
		for (const adapter of providerAdapters) {
			for (const url of [
				'https://evil.example/movie/123',
				`https://www.${adapter.provider}.com.evil.example/movie/123`,
				'file:///movie/123',
				'javascript:alert(1)',
				'https://user:password@www.hulu.com/movie/d2ab699b-67da-4906-a7a4-5bc542c953cf',
			]) {
				expect(destinationFromUrl(adapter.provider, url)).toBeNull();
			}
		}
	});
});
