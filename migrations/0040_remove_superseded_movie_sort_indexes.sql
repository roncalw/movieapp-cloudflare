-- The four v2 indexes serve both sort orders, with and without a language
-- filter. Their leading columns also support the older top-movie reports.
-- Retire the duplicate sort paths so weekly rating and popularity changes
-- no longer rewrite them. Keep the separate vote and release-date indexes.
DROP INDEX IF EXISTS idx_movie_list_items_popularity;
DROP INDEX IF EXISTS idx_movie_list_items_search_popularity_cover;
DROP INDEX IF EXISTS idx_movie_list_items_imdb_sort;
DROP INDEX IF EXISTS idx_movie_list_items_search_imdb_cover;
