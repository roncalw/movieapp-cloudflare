-- Migration 0035 could only UPDATE provider rows already present in the lookup
-- table. This migration INSERTS the provider IDs found missing during the
-- September 2026 US catalog audit. It also keeps five older IDs still
-- referenced by the live provider relationships usable.
--
-- Result: every real provider ID currently used by TMDB or the live US movie
-- provider relationships has an official final-fallback URL. Provider ID -1 is
-- an internal no-provider sentinel and intentionally is not a provider route.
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
VALUES
  ('US', 337, 'Disney Plus', '/5eZ872CghnHFLB1j8grszbrx0dx.png', 3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'Disney+', 'direct', 'disney', 'https://www.disneyplus.com/', CURRENT_TIMESTAMP),
  ('US', 2736, 'Brew', '/mwGw3KrIZxnACdeojp2a5cO41hi.png', 18, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'Brew', 'direct', 'brew', 'https://www.brew.tv/', CURRENT_TIMESTAMP),
  ('US', 2358, 'Lionsgate+ Amazon Channels', '/1356slxu4QrHOMrEVDKHJXRo5sW.png', 163, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'Lionsgate+', 'prime_video_channels', 'prime', 'https://www.amazon.com/gp/video/storefront/', CURRENT_TIMESTAMP),
  ('US', 529, 'ARROW', '/uVhUzKH7taAxHZGrRMZ4IqIbQxe.png', 363, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'ARROW', 'direct', 'arrow', 'https://www.arrow-player.com/', CURRENT_TIMESTAMP),
  ('US', 2745, 'Sony Pictures Core Amazon Channel', '/uNyIRlzYb0Hf7Ix6Q3MKms0ERgA.png', 371, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'Sony Pictures Core', 'prime_video_channels', 'prime', 'https://www.amazon.com/gp/video/storefront/', CURRENT_TIMESTAMP),
  ('US', 2754, 'Howdy Amazon Channel', '/dI7GHS1st3jWH8eW21x5YnJdUFN.png', 372, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'Howdy', 'prime_video_channels', 'prime', 'https://www.amazon.com/gp/video/storefront/', CURRENT_TIMESTAMP),
  ('US', 531, 'Paramount Plus', '/pkx3klJlwW5JdtaulvDx6hDNtch.png', 18, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'Paramount+', 'direct', 'paramount', 'https://www.paramountplus.com/', CURRENT_TIMESTAMP),
  ('US', 1770, 'Paramount+ with Showtime', '/AusL5j2w46QBdoM9ePe3g1rtDUV.png', 19, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'Paramount+ with Showtime', 'direct', 'paramount', 'https://www.paramountplus.com/', CURRENT_TIMESTAMP),
  ('US', 1853, 'Paramount Plus Apple TV channel', '/xu4LyKTwasTbta1Z0qWtZG48yZ3.png', 23, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'Paramount+', 'apple_tv_channels', 'apple', 'https://tv.apple.com/', CURRENT_TIMESTAMP),
  ('US', 1832, 'Popflick', '/czv0zUnN4pkUhC8nRaRKDDZcwyB.png', 156, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'Popflick', 'direct', 'popflick', 'https://popflick.com/', CURRENT_TIMESTAMP),
  ('US', 2450, 'BongFlix Amazon Channel', '/rIbwSuGYdKBLmeGnuvHnisXMOnK.png', 295, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'BongFlix', 'prime_video_channels', 'prime', 'https://www.amazon.com/gp/video/storefront/', CURRENT_TIMESTAMP)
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
