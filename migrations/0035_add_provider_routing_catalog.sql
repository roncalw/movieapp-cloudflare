-- Keep TMDB's provider identity and MovieApp's provider routing information in
-- one Cloudflare-owned catalog. TMDB refreshes the name, logo, and priority;
-- these nullable MovieApp columns are maintained independently and therefore
-- survive every TMDB lookup refresh.
ALTER TABLE tmdb_watch_provider_lookup ADD COLUMN display_service_name TEXT;
ALTER TABLE tmdb_watch_provider_lookup ADD COLUMN subscription_category TEXT;
ALTER TABLE tmdb_watch_provider_lookup ADD COLUMN playback_platform TEXT;
ALTER TABLE tmdb_watch_provider_lookup ADD COLUMN official_homepage_url TEXT;
ALTER TABLE tmdb_watch_provider_lookup ADD COLUMN routing_updated_at TEXT;

-- Existing exact-title rows were stored without their TMDB monetization type.
-- Keep that table for rollback compatibility and use this offer-aware table for
-- new reads and writes. A provider can offer the same movie as a subscription,
-- rental, purchase, or ad-supported title, and those destinations must not
-- overwrite one another.
CREATE TABLE movie_streaming_offer_links (
  tmdb_id INTEGER NOT NULL,
  tmdb_provider_id INTEGER NOT NULL,
  provider_key TEXT NOT NULL,
  display_service_name TEXT NOT NULL,
  subscription_category TEXT NOT NULL,
  playback_platform TEXT NOT NULL,
  monetization_type TEXT NOT NULL CHECK (
    monetization_type IN ('flatrate', 'ads', 'free', 'rent', 'buy')
  ),
  region TEXT NOT NULL,
  provider_content_id TEXT NOT NULL,
  web_url TEXT NOT NULL,
  native_url TEXT,
  source TEXT NOT NULL CHECK (source IN ('wikidata', 'streaming-availability')),
  resolved_at TEXT NOT NULL,
  PRIMARY KEY (tmdb_id, tmdb_provider_id, monetization_type, region)
);

-- Preserve already resolved subscription links without rewriting or deleting
-- the rollback table.
INSERT OR IGNORE INTO movie_streaming_offer_links (
  tmdb_id,
  tmdb_provider_id,
  provider_key,
  display_service_name,
  subscription_category,
  playback_platform,
  monetization_type,
  region,
  provider_content_id,
  web_url,
  native_url,
  source,
  resolved_at
)
SELECT
  tmdb_id,
  tmdb_provider_id,
  provider_key,
  display_service_name,
  subscription_category,
  playback_platform,
  'flatrate',
  region,
  provider_content_id,
  web_url,
  native_url,
  source,
  resolved_at
FROM movie_streaming_route_links;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Apple TV Store',
    subscription_category = 'direct',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Google Play Movies',
    subscription_category = 'direct',
    playback_platform = 'google_play',
    official_homepage_url = 'https://play.google.com/store/movies',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 3;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Fandango At Home',
    subscription_category = 'direct',
    playback_platform = 'fandango',
    official_homepage_url = 'https://athome.fandango.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 7;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Netflix',
    subscription_category = 'direct',
    playback_platform = 'netflix',
    official_homepage_url = 'https://www.netflix.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 8;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Amazon Prime Video',
    subscription_category = 'direct',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 9;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Amazon Video',
    subscription_category = 'direct',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 10;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'MUBI',
    subscription_category = 'direct',
    playback_platform = 'mubi',
    official_homepage_url = 'https://mubi.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 11;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Hulu',
    subscription_category = 'direct',
    playback_platform = 'hulu',
    official_homepage_url = 'https://www.hulu.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 15;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'STARZ',
    subscription_category = 'direct',
    playback_platform = 'starz',
    official_homepage_url = 'https://www.starz.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 43;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Microsoft Store',
    subscription_category = 'direct',
    playback_platform = 'microsoft',
    official_homepage_url = 'https://www.microsoft.com/store/movies-and-tv',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 68;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Tubi TV',
    subscription_category = 'direct',
    playback_platform = 'tubi',
    official_homepage_url = 'https://tubitv.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 73;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'FlixFling',
    subscription_category = 'direct',
    playback_platform = 'flixfling',
    official_homepage_url = 'https://www.flixfling.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 116;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Amazon Prime Video',
    subscription_category = 'direct',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 119;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'BritBox',
    subscription_category = 'direct',
    playback_platform = 'britbox',
    official_homepage_url = 'https://www.britbox.com/us/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 151;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Curiosity Stream',
    subscription_category = 'direct',
    playback_platform = 'curiosity',
    official_homepage_url = 'https://curiositystream.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 190;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'YouTube',
    subscription_category = 'direct',
    playback_platform = 'youtube',
    official_homepage_url = 'https://www.youtube.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 192;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'AcornTV',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 196;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'BritBox',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 197;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Fandor',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 199;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'MUBI',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 201;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Screambox',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 202;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Shudder',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 204;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Sundance Now',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 205;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'The Roku Channel',
    subscription_category = 'direct',
    playback_platform = 'roku',
    official_homepage_url = 'https://therokuchannel.roku.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 207;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'fuboTV',
    subscription_category = 'direct',
    playback_platform = 'fubo',
    official_homepage_url = 'https://www.fubo.tv/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 257;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Criterion Channel',
    subscription_category = 'direct',
    playback_platform = 'criterion',
    official_homepage_url = 'https://www.criterionchannel.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 258;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Crunchyroll',
    subscription_category = 'direct',
    playback_platform = 'crunchyroll',
    official_homepage_url = 'https://www.crunchyroll.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 283;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'BFI Player',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 287;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Cinemax',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 289;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Hallmark+',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 290;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'MZ Choice',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 291;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'PBS Kids',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 293;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'PBS Masterpiece',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 294;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'RetroCrush',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 295;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Pluto TV',
    subscription_category = 'direct',
    playback_platform = 'plutotv',
    official_homepage_url = 'https://pluto.tv/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 300;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Disney+',
    subscription_category = 'direct',
    playback_platform = 'disney',
    official_homepage_url = 'https://www.disneyplus.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 337;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Apple TV+',
    subscription_category = 'direct',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 350;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Peacock Premium',
    subscription_category = 'direct',
    playback_platform = 'peacock',
    official_homepage_url = 'https://www.peacocktv.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 386;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Peacock Premium Plus',
    subscription_category = 'direct',
    playback_platform = 'peacock',
    official_homepage_url = 'https://www.peacocktv.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 387;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Peacock Premium Plus',
    subscription_category = 'direct',
    playback_platform = 'peacock',
    official_homepage_url = 'https://www.peacocktv.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 388;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Spectrum On Demand',
    subscription_category = 'direct',
    playback_platform = 'spectrum',
    official_homepage_url = 'https://ondemand.spectrum.net/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 486;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Discovery+',
    subscription_category = 'direct',
    playback_platform = 'discovery',
    official_homepage_url = 'https://www.discoveryplus.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 520;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'AMC+',
    subscription_category = 'direct',
    playback_platform = 'amc',
    official_homepage_url = 'https://www.amcplus.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 526;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'AMC+',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 528;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Paramount+',
    subscription_category = 'direct',
    playback_platform = 'paramount',
    official_homepage_url = 'https://www.paramountplus.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 531;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Plex',
    subscription_category = 'direct',
    playback_platform = 'plex',
    official_homepage_url = 'https://watch.plex.tv/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 538;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Paramount+',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 582;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'MGM+',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 583;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Discovery+',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 584;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Full Moon',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 597;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Shout! Factory',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 600;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'FilmBox Live',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 602;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'CuriosityStream',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 603;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Paramount+',
    subscription_category = 'roku_channels',
    playback_platform = 'roku',
    official_homepage_url = 'https://therokuchannel.roku.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 633;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'STARZ',
    subscription_category = 'roku_channels',
    playback_platform = 'roku',
    official_homepage_url = 'https://therokuchannel.roku.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 634;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'AMC+',
    subscription_category = 'roku_channels',
    playback_platform = 'roku',
    official_homepage_url = 'https://therokuchannel.roku.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 635;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'MGM+',
    subscription_category = 'roku_channels',
    playback_platform = 'roku',
    official_homepage_url = 'https://therokuchannel.roku.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 636;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'STUDIOCANAL PRESENTS',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 642;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'ShortsTV',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 688;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Hallmark TV',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 1746;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'STARZ',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 1794;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Netflix Standard with Ads',
    subscription_category = 'direct',
    playback_platform = 'netflix',
    official_homepage_url = 'https://www.netflix.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 1796;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Cohen Media',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 1811;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'HBO Max',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 1825;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'BritBox',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 1852;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Paramount+',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 1853;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'AMC+',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 1854;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'STARZ',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 1855;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'ViX Premium',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 1866;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'HBO Max',
    subscription_category = 'direct',
    playback_platform = 'max',
    official_homepage_url = 'https://play.hbomax.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 1899;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Crunchyroll',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 1968;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'A&E Crime Central',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2033;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Acorn TV',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2034;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'ALLBLK',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2036;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'ARD Plus',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2037;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Arthaus+',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2038;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'BBC Select',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2039;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'BFI Player',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2041;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Carnegie Hall+',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2042;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'OUTtv',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2044;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'UP Faith & Family',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2045;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Tastemade',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2047;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Sundance Now',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2048;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Shudder',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2049;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'ScreenPix',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2050;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Love Nature',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2052;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Lionsgate Play',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2053;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Lifetime Movie Club',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2055;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'IFC Films Unlimited',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2056;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'HISTORY Vault',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2057;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Hallmark+',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2058;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Eros Now Select',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2059;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'CuriosityStream',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2060;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Cinemax',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2061;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'ALLBLK',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2064;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'UP Faith & Family',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2066;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Tastemade',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2068;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'ScreenPix',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2069;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Carnegie Hall+',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2071;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'HISTORY Vault',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2073;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Lifetime Movie Club',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2089;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Amazon Prime Video with Ads',
    subscription_category = 'direct',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2100;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Adrenalina Pura',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2107;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'MGM+',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2142;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Gaia',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2164;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Strand Releasing',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2174;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Apple TV+',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2243;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Qello Concerts by Stingray',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2266;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Stingray Classica',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2273;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Stingray Djazz',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2274;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Stingray Karaoke',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2275;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Viaplay',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2296;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Acaciatv',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2314;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Alchemiya',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2316;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'All warrior network',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2317;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Amebatv',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2318;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Aspire TV',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2320;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'BeFit',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2321;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Best of British Tv',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2323;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Baeble',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2324;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Best Westerns Ever',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2325;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Broadway HD',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2326;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Brown Sugar',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2327;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Lionsgate+',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2358;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'The Coda Collection',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2366;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Midnight Pulp',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2367;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Daring Docs',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2369;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Dekkoo',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2371;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'DocCom',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2376;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'DocuramaFilms',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2377;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Dove',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2378;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Dox',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2379;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Philo',
    subscription_category = 'direct',
    playback_platform = 'philo',
    official_homepage_url = 'https://www.philo.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2383;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Hidive',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2390;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Echoboom',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2392;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Fear Factory',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2394;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Film Movement Plus',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2395;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Fitfusion',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2396;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Food Matters',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2398;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'France Channel',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2400;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Fuse+',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2401;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Hi-YAH',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2403;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Indie Club',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2404;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'IndieFlix Shorts',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2405;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Here TV',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2406;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'IndiePix Unlimited',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2407;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Doki',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2408;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Kartoon Channel',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2414;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Kidstream',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2415;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Magnolia Selects',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2418;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Monsters and Nightmares',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2419;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Marquee TV',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2420;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Passionflix',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2427;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Pinoy Box Office',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2428;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'PBS Documentaries',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2430;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'PBS Living',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2431;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'PixL',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2432;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Great American Pure Flix',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2433;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Revry',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2435;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Ryan and Friends Plus',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2436;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Sensical',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2438;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'ZenLIFE by Stingray',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2439;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Demand Africa',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2442;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'The Surf Network',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2443;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Toku',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2444;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'MovieSphere+',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2445;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'True Royalty',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2446;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'FUEL TV+',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2448;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Dreamscape Kids',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2452;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Green Planet Stream',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2454;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Yoga and Fitness TV',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2462;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Young Hollywood',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2464;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Vemox Cine',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2465;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Warriors and Gangsters',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2466;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Xive TV Documentaries',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2467;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'XLTV',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2468;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Yipee Kids TV',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2470;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Peacock Premium Plus',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2553;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Wonder Project',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2668;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Cineverse',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2704;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Sony Pictures Core',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2745;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Howdy',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2754;

-- Current TMDB identifiers used by the provider rows visible in MovieApp's
-- subscription, ad-supported, and rental examples. Older identifiers above
-- remain configured in case TMDB returns them again.
UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'FXNow',
    subscription_category = 'direct',
    playback_platform = 'fxnow',
    official_homepage_url = 'https://fxnow.fxnetworks.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 123;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'YouTube Free',
    subscription_category = 'direct',
    playback_platform = 'youtube',
    official_homepage_url = 'https://www.youtube.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 235;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'FlixFling',
    subscription_category = 'direct',
    playback_platform = 'flixfling',
    official_homepage_url = 'https://www.flixfling.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 331;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Fandango at Home Free',
    subscription_category = 'direct',
    playback_platform = 'fandango',
    official_homepage_url = 'https://athome.fandango.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 332;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'BET+',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 343;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Amazon Prime Video Free with Ads',
    subscription_category = 'direct',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 613;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Xumo Play',
    subscription_category = 'direct',
    playback_platform = 'xumo',
    official_homepage_url = 'https://play.xumo.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 1963;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'BET+',
    subscription_category = 'apple_tv_channels',
    playback_platform = 'apple',
    official_homepage_url = 'https://tv.apple.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2040;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Plex Channel',
    subscription_category = 'direct',
    playback_platform = 'plex',
    official_homepage_url = 'https://watch.plex.tv/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2077;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'Outside TV Features',
    subscription_category = 'prime_video_channels',
    playback_platform = 'prime',
    official_homepage_url = 'https://www.amazon.com/gp/video/storefront/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2424;

UPDATE tmdb_watch_provider_lookup
SET display_service_name = 'YouTube TV',
    subscription_category = 'direct',
    playback_platform = 'youtube_tv',
    official_homepage_url = 'https://tv.youtube.com/',
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US' AND provider_id = 2528;

-- Complete the US provider rows that existed when this migration was written.
-- Every current provider shown by MovieApp must have an official homepage so
-- the Watch Now button always has a safe final destination. The disabled state
-- is only a defensive guard for a newly introduced TMDB provider during the
-- brief period before its catalog row is reviewed and completed.
WITH current_provider_routes(
  provider_id,
  display_service_name,
  playback_platform,
  official_homepage_url
) AS (
  VALUES
  (25, 'Fandor', 'fandor', 'https://www.fandor.com/'),
  (34, 'MGM Plus', 'mgm_plus', 'https://www.mgmplus.com/'),
  (60, 'Fandango', 'fandango', 'https://www.fandango.com/'),
  (79, 'NBC', 'nbc', 'https://www.nbc.com/'),
  (80, 'AMC', 'amc', 'https://www.amc.com/'),
  (83, 'The CW', 'cw', 'https://www.cwtv.com/'),
  (87, 'Acorn TV', 'acorn', 'https://acorn.tv/'),
  (99, 'Shudder', 'shudder', 'https://www.shudder.com/'),
  (100, 'GuideDoc', 'guidedoc', 'https://guidedoc.tv/'),
  (143, 'Sundance Now', 'sundance_now', 'https://www.sundancenow.com/'),
  (148, 'ABC', 'abc', 'https://abc.com/'),
  (155, 'History', 'history', 'https://www.history.com/'),
  (156, 'A&E', 'aetv', 'https://www.aetv.com/'),
  (157, 'Lifetime', 'lifetime', 'https://www.mylifetime.com/'),
  (175, 'Netflix Kids', 'netflix', 'https://www.netflix.com/kids'),
  (188, 'YouTube Premium', 'youtube', 'https://www.youtube.com/premium'),
  (191, 'Kanopy', 'kanopy', 'https://www.kanopy.com/'),
  (209, 'PBS', 'pbs', 'https://www.pbs.org/'),
  (211, 'Freeform', 'freeform', 'https://www.freeform.com/'),
  (212, 'Hoopla', 'hoopla', 'https://www.hoopladigital.com/'),
  (251, 'ALLBLK', 'allblk', 'https://allblk.tv/'),
  (260, 'WWE Network', 'wwe', 'https://network.wwe.com/'),
  (268, 'History Vault', 'history_vault', 'https://www.historyvault.com/'),
  (278, 'Pure Flix', 'pureflix', 'https://www.pureflix.com/'),
  (284, 'Lifetime Movie Club', 'lifetime_movie_club', 'https://www.lifetimemovieclub.com/'),
  (299, 'Sling TV Orange and Blue', 'sling', 'https://www.sling.com/'),
  (309, 'Sun Nxt', 'sunnxt', 'https://www.sunnxt.com/'),
  (315, 'Hoichoi', 'hoichoi', 'https://www.hoichoi.tv/'),
  (318, 'Adult Swim', 'adult_swim', 'https://www.adultswim.com/'),
  (322, 'USA Network', 'usa_network', 'https://www.usanetwork.com/'),
  (344, 'Rakuten Viki', 'viki', 'https://www.viki.com/'),
  (361, 'TCM', 'tcm', 'https://www.tcm.com/watchtcm'),
  (363, 'TNT', 'tnt', 'https://www.tntdrama.com/'),
  (368, 'IndieFlix', 'indieflix', 'https://www.indieflix.com/'),
  (397, 'BBC America', 'bbc_america', 'https://www.bbcamerica.com/'),
  (417, 'Here TV', 'here_tv', 'https://www.heretv.com/'),
  (427, 'Mhz Choice', 'mhz_choice', 'https://mhzchoice.com/'),
  (430, 'HiDive', 'hidive', 'https://www.hidive.com/'),
  (432, 'Flix Premiere', 'flix_premiere', 'https://flixpremiere.com/'),
  (433, 'OVID', 'ovid', 'https://www.ovid.tv/'),
  (438, 'Chai Flicks', 'chai_flicks', 'https://www.chaiflicks.com/'),
  (439, 'Shout! Factory TV', 'shout_tv', 'https://shoutfactorytv.com/'),
  (444, 'Dekkoo', 'dekkoo', 'https://www.dekkoo.com/'),
  (446, 'Retrocrush', 'retrocrush', 'https://www.retrocrush.tv/'),
  (455, 'Night Flight Plus', 'night_flight_plus', 'https://www.nightflightplus.com/'),
  (457, 'VIX', 'vix', 'https://vix.com/'),
  (464, 'Kocowa', 'kocowa', 'https://www.kocowa.com/'),
  (473, 'Revry', 'revry', 'https://revry.tv/'),
  (475, 'DOCSVILLE', 'docsville', 'https://www.docsville.com/'),
  (503, 'Hi-YAH', 'hi_yah', 'https://www.hiyahtv.com/'),
  (506, 'TBS', 'tbs', 'https://www.tbs.com/'),
  (507, 'tru TV', 'trutv', 'https://www.trutv.com/'),
  (508, 'DisneyNOW', 'disneynow', 'https://disneynow.com/'),
  (514, 'AsianCrush', 'asiancrush', 'https://www.asiancrush.com/'),
  (532, 'aha', 'aha', 'https://www.aha.video/'),
  (546, 'WOW Presents Plus', 'wow_presents_plus', 'https://www.wowpresentsplus.com/'),
  (551, 'Magellan TV', 'magellan_tv', 'https://www.magellantv.com/'),
  (554, 'BroadwayHD', 'broadwayhd', 'https://www.broadwayhd.com/'),
  (559, 'Filmzie', 'filmzie', 'https://filmzie.com/'),
  (562, 'MovieSaints', 'moviesaints', 'https://moviesaints.com/'),
  (567, 'True Story', 'true_story', 'https://truestory.film/'),
  (569, 'DocAlliance Films', 'dafilms', 'https://dafilms.com/'),
  (575, 'OnDemandKorea', 'ondemandkorea', 'https://www.ondemandkorea.com/'),
  (579, 'Film Movement Plus', 'film_movement_plus', 'https://filmmovementplus.com/'),
  (581, 'iQIYI', 'iqiyi', 'https://www.iq.com/'),
  (585, 'Metrograph', 'metrograph', 'https://metrograph.com/'),
  (638, 'Public Domain Movies', 'public_domain_movies', 'https://publicdomainmovie.net/'),
  (677, 'Eventive', 'eventive', 'https://www.eventive.org/'),
  (692, 'Cultpix', 'cultpix', 'https://cultpix.com/'),
  (701, 'FilmBox+', 'filmbox_plus', 'https://www.filmboxplus.com/'),
  (1715, 'Shahid VIP', 'shahid', 'https://shahid.mbc.net/'),
  (1718, 'ESPN', 'espn', 'https://www.espn.com/watch/'),
  (1768, 'ESPN Plus', 'espn', 'https://plus.espn.com/'),
  (1771, 'Takflix', 'takflix', 'https://takflix.com/'),
  (1793, 'Klassiki', 'klassiki', 'https://klassiki.online/'),
  (1860, 'Univer Video', 'univer_video', 'https://www.univervideo.com/'),
  (1875, 'Runtime', 'runtime', 'https://www.runtime.tv/'),
  (1956, 'Angel Studios', 'angel', 'https://www.angel.com/'),
  (1957, 'Cineverse', 'cineverse', 'https://www.cineverse.com/'),
  (1958, 'AD tv', 'ad_tv', 'https://adtv.ae/'),
  (1960, 'Midnight Pulp', 'midnight_pulp', 'https://www.midnightpulp.com/'),
  (1964, 'National Geographic', 'national_geographic', 'https://www.nationalgeographic.com/tv/'),
  (1965, 'Pluto TV Live', 'pluto', 'https://pluto.tv/'),
  (1971, 'DistroTV', 'distrotv', 'https://www.distro.tv/'),
  (1972, 'myfilmfriend', 'myfilmfriend', 'https://myfilmfriend.com/'),
  (1976, 'Outside Watch', 'outside', 'https://watch.outsideonline.com/'),
  (1990, 'GlewedTV', 'glewedtv', 'https://glewed.tv/'),
  (2078, 'Troma NOW', 'troma', 'https://watch.troma.com/'),
  (2129, 'BYUtv', 'byutv', 'https://www.byutv.org/'),
  (2135, 'Kino Film Collection', 'kino_film_collection', 'https://www.kinofilmcollection.com/'),
  (2239, 'FlixHouse', 'flixhouse', 'https://flixhouse.com/'),
  (2285, 'JustWatch TV', 'justwatch_tv', 'https://www.justwatch.com/us/provider/justwatchtv'),
  (2303, 'Paramount Plus Premium', 'paramount', 'https://www.paramountplus.com/'),
  (2308, 'Darkroom', 'darkroom', 'https://www.darkroom.film/'),
  (2330, 'Jolt Film', 'jolt', 'https://jolt.film/'),
  (2409, 'Fawesome', 'fawesome', 'https://fawesome.tv/'),
  (2411, 'Eternal Family', 'eternal_family', 'https://eternal.tv/'),
  (2478, 'FOUND TV', 'found_tv', 'https://foundtv.com/'),
  (2479, 'Stupid Co', 'stupid_co', 'https://stupidco.biz/'),
  (2480, 'Gaiam TV Yoga & Fit', 'gaia', 'https://www.gaia.com/'),
  (2529, 'Vimeo', 'vimeo', 'https://vimeo.com/watch'),
  (2533, 'Mometu', 'mometu', 'https://mometu.com/'),
  (2555, 'Bloodstream', 'bloodstream', 'https://home.bloodstreamtv.com/'),
  (2565, 'MovieMe', 'movieme', 'https://movieme.co/'),
  (2603, 'KableOne', 'kableone', 'https://kableone.com/'),
  (2616, 'Paramount Plus Essential', 'paramount', 'https://www.paramountplus.com/'),
  (2620, 'CaixaForum+', 'caixaforum_plus', 'https://caixaforumplus.org/'),
  (2621, 'KQED', 'kqed', 'https://www.kqed.org/tv'),
  (2623, 'Artiflix', 'artiflix', 'https://artiflix.com/'),
  (2657, 'WETA+', 'weta_plus', 'https://weta.org/wetaplus'),
  (2667, 'YOW.tv', 'yow', 'https://yow.tv/'),
  (2679, 'Amasian TV', 'amasian', 'https://amasian.tv/'),
  (2684, 'TPT', 'tpt', 'https://www.tpt.org/watch/'),
  (2685, 'Artify', 'artify', 'https://artify.tv/'),
  (2703, 'Chilling', 'chilling', 'https://chillingapp.com/')
)
UPDATE tmdb_watch_provider_lookup
SET display_service_name = (
      SELECT display_service_name
      FROM current_provider_routes
      WHERE current_provider_routes.provider_id = tmdb_watch_provider_lookup.provider_id
    ),
    subscription_category = 'direct',
    playback_platform = (
      SELECT playback_platform
      FROM current_provider_routes
      WHERE current_provider_routes.provider_id = tmdb_watch_provider_lookup.provider_id
    ),
    official_homepage_url = (
      SELECT official_homepage_url
      FROM current_provider_routes
      WHERE current_provider_routes.provider_id = tmdb_watch_provider_lookup.provider_id
    ),
    routing_updated_at = CURRENT_TIMESTAMP
WHERE region = 'US'
  AND provider_id IN (SELECT provider_id FROM current_provider_routes);
