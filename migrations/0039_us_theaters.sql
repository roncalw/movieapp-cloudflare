-- One small US list is replaced atomically after every page has been read.
CREATE TABLE us_theater_movies (tmdb_id INTEGER PRIMARY KEY);
CREATE TABLE us_theater_refresh (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  through_date TEXT NOT NULL,
  movie_count INTEGER NOT NULL CHECK (movie_count > 0)
);
