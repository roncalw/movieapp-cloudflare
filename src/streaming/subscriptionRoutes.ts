/**
 * Provider route identities are stored in Cloudflare D1. This file contains
 * only the route shape, presentation labels, and Movie of the Night add-on
 * identifiers needed by the Worker resolver.
 */
export type PlaybackPlatform = string;

export const subscriptionCategories = [
	{ key: 'direct', label: 'Direct Subscriptions' },
	{ key: 'prime_video_channels', label: 'Prime Video Channels' },
	{ key: 'disney_plus', label: 'Disney+' },
	{ key: 'apple_tv_channels', label: 'Apple TV Channels' },
	{ key: 'roku_channels', label: 'The Roku Channel' },
] as const;

export type SubscriptionCategory = (typeof subscriptionCategories)[number]['key'];

export type WatchMonetizationType = 'flatrate' | 'ads' | 'free' | 'rent' | 'buy';

export type SubscriptionRoute = {
	tmdbProviderId: number;
	providerKey: string;
	displayServiceName: string;
	subscriptionCategory: SubscriptionCategory;
	playbackPlatform: PlaybackPlatform | null;
	officialHomepageUrl: string | null;
	addonIds: readonly string[];
};

// Movie of the Night identifies channel offers with its own add-on IDs. This
// integration-specific translation deliberately stays in Worker code rather
// than being mixed into the TMDB provider catalog.
const movieNightAddonIds = new Map<number, readonly string[]>([
	[196, ['acorn']],
	[197, ['britbox', 'britboxpremierus']],
	[199, ['fandor']],
	[201, ['mubi']],
	[202, ['screambox']],
	[204, ['shuddertv', 'shuddertvus']],
	[205, ['docclub']],
	[289, ['cinemax']],
	[290, ['hallmark']],
	[293, ['pbskids']],
	[294, ['masterpiece']],
	[295, ['viewster']],
	[528, ['amcplus']],
	[582, ['paramountpremium', 'cbsaacf']],
	[583, ['epix']],
	[584, ['discoveryplus']],
	[597, ['fullmoon']],
	[603, ['curiositystreamstandard']],
	[633, ['paramountplus']],
	[634, ['starz']],
	[635, ['amcplus']],
	[636, ['epix']],
	[688, ['shortstvus']],
	[1794, ['starzSub']],
	[1825, ['maxliveeventsus', 'hbomaxus']],
	[1852, ['tvs.sbd.1000294']],
	[1853, ['tvs.sbd.1000230']],
	[1854, ['tvs.sbd.1000383']],
	[1855, ['tvs.sbd.1000231']],
	[1866, ['vixplusus']],
	[1968, ['crunchyrollus']],
	[2033, ['tvs.sbd.1000332']],
	[2034, ['tvs.sbd.1000212']],
	[2036, ['tvs.sbd.1000214']],
	[2039, ['tvs.sbd.1000415']],
	[2042, ['tvs.sbd.1000473']],
	[2044, ['tvs.sbd.1000266']],
	[2045, ['tvs.sbd.1000257']],
	[2047, ['tvs.sbd.1000211']],
	[2048, ['tvs.sbd.1000208']],
	[2049, ['tvs.sbd.1000206']],
	[2050, ['tvs.sbd.1000464']],
	[2055, ['tvs.sbd.1000229']],
	[2057, ['tvs.sbd.1000228', 'tvs.sbd.10920']],
	[2058, ['tvs.sbd.1000362']],
	[2059, ['tvs.sbd.1000301']],
	[2060, ['tvs.sbd.1000227']],
	[2061, ['tvs.sbd.1000244']],
	[2064, ['umc']],
	[2066, ['upfaithfamily']],
	[2068, ['tastemade']],
	[2069, ['screenpix']],
	[2071, ['carnegiehallplusus']],
	[2073, ['historyvault']],
	[2089, ['lifetimemovieclub']],
	[2142, ['tvs.sbd.1000185']],
	[2164, ['gaia']],
	[2174, ['strandreleasing']],
	[2243, ['appletvus']],
	[2273, ['stingrayclassica']],
	[2274, ['stingraydjazz']],
	[2275, ['stingraykaraoke']],
	[2296, ['viaplayus']],
	[2314, ['acaciatv']],
	[2320, ['aspireTVus']],
	[2321, ['befit']],
	[2325, ['bestwesternsever']],
	[2326, ['broadwayhd']],
	[2358, ['lionsgateplusus']],
	[2366, ['codacollection']],
	[2367, ['contv']],
	[2369, ['daringdocs']],
	[2371, ['dekkoo']],
	[2379, ['dox']],
	[2390, ['hidiveus']],
	[2394, ['fearfactory']],
	[2395, ['filmmovementus']],
	[2400, ['france_channel']],
	[2401, ['fuse']],
	[2403, ['hiyah']],
	[2404, ['indieclub']],
	[2406, ['heretv']],
	[2407, ['indiepix']],
	[2408, ['jedge']],
	[2414, ['kidgenius']],
	[2415, ['kidstream']],
	[2418, ['magnoliaselects']],
	[2419, ['mandn']],
	[2420, ['marqueetvus']],
	[2427, ['passionflix']],
	[2428, ['pbo']],
	[2430, ['pbsdoc']],
	[2431, ['pbsliving']],
	[2432, ['pixl']],
	[2433, ['pureflixus1']],
	[2435, ['revry']],
	[2436, ['ryanfriends']],
	[2438, ['sensicalus']],
	[2439, ['stingrayzenlifeus']],
	[2442, ['theafricachannelus']],
	[2443, ['thesurfnetwork']],
	[2444, ['toku']],
	[2445, ['tribecashortlist']],
	[2446, ['trueroyalty']],
	[2448, ['vaporvue']],
	[2465, ['vemoxcine']],
	[2467, ['xivetv']],
	[2468, ['xltv']],
	[2553, ['peacockus', 'peacockholdoutus', 'peacockadsus']],
	[2668, ['wonderprojectus']],
	[2704, ['cineverseus']],
	[2745, ['spcoreus']],
	[2754, ['howdyus']],
]);

export function movieNightAddonIdsForProviderId(providerId: number): readonly string[] {
	return movieNightAddonIds.get(providerId) ?? [];
}

export function subscriptionCategoryLabel(category: SubscriptionCategory): string {
	return subscriptionCategories.find((value) => value.key === category)?.label ?? category;
}
