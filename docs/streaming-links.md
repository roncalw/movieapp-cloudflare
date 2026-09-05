# Movie provider routing and Watch Now links

## Read this first

MovieApp uses TMDB to decide which providers currently offer a movie in the
United States. Cloudflare D1 tells MovieApp how each exact TMDB provider route
should be labelled, grouped, and opened.

Every current provider shown in MovieApp's ad-supported, subscription, or
rental sections must have an official base URL in D1. When the customer taps
`Watch Now`, the Worker tries to find an exact movie page. If no exact movie
page can be found, the Worker opens that stored official homepage.

The disabled button is only a defensive guard for a new TMDB provider during
the short period before its route and homepage have been reviewed. It is not an
acceptable steady state for a provider in TMDB's current US movie catalog.

### Simple responsibility map

| Question | Owner |
| --- | --- |
| Does the provider currently offer this movie? | TMDB movie watch-provider response |
| What exact provider route did the customer select? | TMDB provider ID plus monetization type |
| How is the route labelled and grouped? | `tmdb_watch_provider_lookup` in D1 |
| Which platform should open? | D1 `playback_platform` |
| What exact movie URL should open? | Worker resolver and D1 exact-link cache |
| What opens when no exact movie URL is available? | D1 `official_homepage_url` |

D1 never makes a provider appear on a movie. It only supplies routing metadata
for a provider that TMDB already returned for that movie.

Advanced Search treats each named streamer tile as one D1 playback-platform
family. For example, Peacock Premium (`386`) and Peacock Premium Plus (`387`)
both have `playback_platform = peacock`, so the Peacock tile finds either one
and Other Streamers finds neither. Other includes only direct providers whose
playback platform is outside the twelve named platforms. Parent-platform
channel routes remain separate because their subscription category is not
`direct`. This uses the existing provider catalog and requires no additional
table or column.

## Customer tap flow

```text
TMDB returns the movie's US providers
        |
        v
MovieApp displays ad-supported, subscription, and rental rows
        |
        v
Customer taps Watch Now on one exact route
        |
        v
MovieApp sends movie ID + provider ID + offer type + US region
        |
        v
Worker loads the route from the D1 provider catalog
        |
        +-- Exact link already cached --------> return it
        |
        +-- Wikidata or Movie of the Night
        |   finds a valid exact link ----------> save and return it
        |
        +-- No valid exact link --------------> return D1 official homepage
```

MovieApp shows the spinner immediately after the tap. Merely opening or
scrolling Movie Details does not call the exact-link resolver or spend a Movie
of the Night request.

## Exact provider routes stay distinct

The exact TMDB provider ID is retained from TMDB through the UI, Worker request,
D1 key, resolver, and response validation. A direct service and the same service
sold through another platform are separate routes.

| Selected TMDB route | Customer sees | Group | Playback platform |
| --- | --- | --- | --- |
| AMC+ `526` | AMC+ | Direct Subscriptions | AMC+ |
| AMC+ Amazon Channel `528` | AMC+ | Prime Video Channels | Prime Video |
| STARZ `43` | STARZ | Direct Subscriptions | STARZ |
| STARZ Amazon Channel `1794` | STARZ | Prime Video Channels | Prime Video |
| STARZ Apple TV Channel `1855` | STARZ | Apple TV Channels | Apple TV |

MovieApp does not guess which subscription the customer owns. If TMDB returns
both routes, MovieApp shows both and lets the customer select the correct one.

The supported grouping categories are:

- `direct`
- `prime_video_channels`
- `disney_plus`
- `apple_tv_channels`
- `roku_channels`

Only the subscription list is grouped. Ad-supported and rental providers stay
in flat lists, but they use the same `Watch Now` flow.

## Advanced Search and the Other choice

The twelve named service tiles and the `Other Streamers` tile are search controls. They do
not change the provider catalog or the provider-refresh pipeline.

| Selection | Worker request | Meaning |
| --- | --- | --- |
| One or more named services | `providerIds=<TMDB IDs>` | Match any named provider ID |
| Other Streamers | `providerGroups=other_direct` | Match direct providers outside the twelve named services |
| Named services plus Other | Both parameters | Match either side using OR |
| Add All | `watchMonetizationTypes=flatrate` | Match every current subscription route, including parent-platform channels |

`other_direct` is a semantic group, not a fake TMDB provider. The Worker finds
it by joining `movie_watch_providers` to `tmdb_watch_provider_lookup`, requiring
`subscription_category = 'direct'`, and excluding the exact IDs represented by
the twelve named tiles. This means BritBox and other smaller direct services
can match Other Streamers, while their Prime Video, Apple TV, and Roku channel
variants stay out of Other Streamers. Add All still includes every one of those
routes.

The existing covering movie-provider index and provider-catalog primary key
support this query. No migration or provider backfill is required. A
production-shaped September 5, 2026 page query returned 21 rows in about 18
milliseconds, read 193 D1 rows, and wrote zero rows.

## Provider catalog

`tmdb_watch_provider_lookup` is the single mutable provider catalog. MovieApp
downloads it from:

```text
GET /streaming-providers?region=US
```

Each response row contains:

| Field | Meaning |
| --- | --- |
| `tmdbProviderId` | Exact provider identity returned by TMDB |
| `providerName` | Current TMDB provider name |
| `displayServiceName` | Short customer-facing service name |
| `subscriptionCategory` | Direct or parent-platform UI group |
| `playbackPlatform` | Platform whose destination must be resolved and opened |
| `officialHomepageUrl` | Guaranteed final destination when no exact title link exists |
| `launchAvailable` | True only when the official homepage is present |

MovieApp stores the last valid catalog in AsyncStorage so a temporary network
failure does not remove provider routing. It does not contain a second hardcoded
list of provider IDs or homepages.

### Catalog completeness rule

For every real provider ID in TMDB's current US movie-provider list:

1. A US row must exist in `tmdb_watch_provider_lookup`.
2. `display_service_name` must be populated.
3. `subscription_category` must be populated.
4. `playback_platform` must be populated.
5. `official_homepage_url` must be a reviewed HTTPS provider or parent-platform
   homepage.

Provider ID `-1` is an internal no-provider marker in historical relationship
data. It is not a provider route and must not be exposed in the public catalog.

At the September 5, 2026 audit, the live catalog contained all providers in
TMDB's current US movie-provider list, plus older provider IDs still used by
live US relationships. Every real row had a homepage and the public endpoint
reported zero disabled routes.

## Adding or correcting a provider without changing application code

Provider data changes do not require a MovieApp release or Worker deployment.

1. Run the protected TMDB watch-provider lookup refresh. This inserts new TMDB
   IDs and updates TMDB-owned names, logos, and priorities without overwriting
   MovieApp's routing columns.
2. Compare TMDB's current US provider IDs with the D1 catalog.
3. Research the provider's official homepage and determine the actual playback
   platform. Amazon and Apple channel variants must point to their parent
   platform rather than the standalone content service.
4. Submit the reviewed routing values through the protected admin endpoint.
5. Read the public endpoint and confirm the provider reports
   `launchAvailable: true`.
6. Test one real movie row on both iOS and Android.

The two protected operations are:

```text
POST /admin/import/tmdb/watch-provider-lookup-refresh-manual
POST /admin/streaming-providers
```

The manual provider update requires an existing TMDB row, a two-letter region,
a positive provider ID, a supported category, a valid playback-platform key,
and a safe HTTPS homepage. It cannot clear the homepage. Only an exact-title URL
format that the resolver does not yet understand requires a code change; the
official-homepage fallback works from D1 alone.

## Exact-link resolution

The Worker uses this order after loading the selected route:

1. `movie_streaming_offer_links` for the exact movie, provider, offer type, and
   region.
2. Reusable validated candidates learned during a prior movie lookup.
3. TMDB external IDs and structured Wikidata properties.
4. Streaming Availability API by Movie of the Night, subject to the shared
   request budget and cooldown controls.
5. The selected route's D1 official homepage.

An exact destination is accepted only when its domain, path, content ID,
playback platform, region, and offer identity match the selected route. A Prime
Video Channel selection resolves against Prime Video. An Apple TV Channel
selection resolves against Apple TV. A direct AMC+ or STARZ selection stays on
the standalone service.

The Movie of the Night service/add-on translation remains Worker code because
it is resolver protocol logic. API keys and supplier-specific add-on IDs are not
returned by the public provider-catalog endpoint.

## D1 tables

| Table | Purpose |
| --- | --- |
| `tmdb_watch_provider_lookup` | TMDB provider metadata plus MovieApp labels, category, playback platform, and official homepage |
| `movie_streaming_offer_links` | Exact destinations keyed by movie, exact provider, monetization type, and region |
| `movie_streaming_route_links` | Earlier subscription-only exact links retained for rollback compatibility |
| `movie_streaming_links` | Earlier normalized direct-provider links retained for rollback compatibility |
| `streaming_link_candidates` | Validated supplier candidates that may be reused for the same movie |
| `streaming_link_lookups` | Shared request lease, cached miss, and retry timing |
| `streaming_api_budget` | Monthly Movie of the Night request reservations and temporary blocks |

`movie_streaming_offer_links` separates `flatrate`, `ads`, `free`, `rent`, and
`buy`, so one offer type cannot overwrite another. Direct and bundled provider
IDs also remain separate.

## HTTP contracts

### Public provider catalog

```text
GET /streaming-providers?region=US
```

Only `region` is accepted, exactly once. No API secret or Movie of the Night
add-on mapping is returned.

### Resolve one selected route

```text
GET /streaming-link?tmdbId=492188&providerId=8&region=US&monetizationType=flatrate
```

All parameters must appear exactly once. IDs must be positive integers. The
region is normalized to two uppercase letters. The monetization type must be
`flatrate`, `ads`, `free`, `rent`, or `buy`; older clients that omit it default
to `flatrate`.

A successful exact response includes the exact route identity, provider content
ID, validated web/native URLs, source, and cache status. A homepage response
uses `destinationType: provider_homepage`, returns the D1 homepage, and has no
provider content ID. Responses use `Cache-Control: no-store`; persistent exact
results live in D1.

## Security and cost controls

- `STREAMING_AVAILABILITY_API_KEY` remains a Cloudflare secret.
- The key is never compiled into MovieApp, returned to the client, placed in a
  redirect URL, or written to logs.
- A D1 lease permits only one backup lookup per movie at a time across Worker
  instances.
- Successful results and misses are retained so repeated taps do not repeatedly
  spend backup requests.
- The monthly D1 budget reserves requests before sending them. A failed request
  is not automatically refunded because the supplier may already have counted
  it.
- TMDB, Wikidata, and Movie of the Night requests use short timeouts and do not
  follow redirects.
- MovieApp validates the returned movie, provider, offer type, route metadata,
  and URL before opening it.

## Primary maintenance files

| File | Responsibility |
| --- | --- |
| `src/httpRouting/streamingProviders.ts` | Public catalog and protected manual route update |
| `src/httpRouting/streamingLink.ts` | Resolver request validation and HTTP response |
| `src/streaming/providerRoutes.ts` | D1 catalog reads, validation, and Movie of the Night add-on attachment |
| `src/streaming/streamingLinkResolver.ts` | Lookup order, cache, fallback, and logging |
| `src/streaming/providerCatalog.ts` | Exact-link platform adapters and strict URL parsers |
| `src/streaming/providerAdapters.ts` | Wikidata and Movie of the Night candidate selection |
| `src/streaming/subscriptionRoutes.ts` | Route types, category labels, and supplier add-on translation |
| `src/imports/tmdbLookupRefresh.ts` | TMDB-owned provider name, logo, and priority refresh |
| `migrations/0035_add_provider_routing_catalog.sql` | Provider-routing columns and offer-aware exact-link table |
| `migrations/0036_complete_us_provider_routing_catalog.sql` | Missing current and live relationship provider rows found in the catalog audit |
| `migrations/0037_add_pijama_films_provider_route.sql` | Provider added by TMDB after the first audit |

## Verification checklist

1. Compare the current TMDB US movie-provider IDs with
   `GET /streaming-providers?region=US`; the missing set must be empty.
2. Confirm every public catalog row has `launchAvailable: true`.
3. Confirm every real provider ID in live US movie relationships has a catalog
   row. Exclude only the `-1` no-provider marker.
4. Test a direct service and its parent-platform variant separately.
5. Test an ad-supported row, a direct subscription row, a channel row, and a
   rental row.
6. Force an exact-link miss and confirm the response returns that exact route's
   stored official homepage.
7. Run `npm test`, `npx tsc --noEmit`, and the MovieApp test/type/lint checks.
8. Build and inspect Movie Details on both iOS and Android.

## Supplier references

- [TMDB movie external IDs](https://developer.themoviedb.org/reference/movie-external-ids)
- [TMDB watch providers](https://developer.themoviedb.org/reference/watch-providers-movie-list)
- [Wikidata Netflix ID property](https://www.wikidata.org/wiki/Property:P1874)
- [Streaming Availability API quickstart](https://docs.movieofthenight.com/guide/quickstart)
- [Streaming Availability show endpoint](https://docs.movieofthenight.com/resource/shows#get-a-show)
- [Streaming Availability terms](https://developers.movieofthenight.com/terms-and-conditions)
