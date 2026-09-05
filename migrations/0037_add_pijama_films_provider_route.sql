-- TMDB added Pijama Films after the preceding provider-catalog audit. Keep the
-- final-fallback guarantee intact by adding its official homepage before any
-- MovieApp screen needs to display the new provider.
INSERT INTO tmdb_watch_provider_lookup (
  region,
  provider_id,
  provider_name,
  logo_path,
  display_priority,
  last_refreshed_at,
  created_at,
  updated_at,
  display_service_name,
  subscription_category,
  playback_platform,
  official_homepage_url,
  routing_updated_at
)
VALUES (
  'US',
  2765,
  'Pijama Films',
  '/fy6GVs6ZtKluakv0Z5nuLesmTqx.png',
  375,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP,
  'Pijama Films',
  'direct',
  'pijama_films',
  'https://pijamafilms.com/',
  CURRENT_TIMESTAMP
)
ON CONFLICT(region, provider_id) DO UPDATE SET
  provider_name = excluded.provider_name,
  logo_path = excluded.logo_path,
  display_priority = excluded.display_priority,
  last_refreshed_at = excluded.last_refreshed_at,
  updated_at = CURRENT_TIMESTAMP,
  display_service_name = excluded.display_service_name,
  subscription_category = excluded.subscription_category,
  playback_platform = excluded.playback_platform,
  official_homepage_url = excluded.official_homepage_url,
  routing_updated_at = CURRENT_TIMESTAMP;
