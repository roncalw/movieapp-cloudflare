-- Each refresh writes a separate list. Only the provider apply step switches
-- the list readers see, so an interrupted download cannot hide live offers.
CREATE TABLE us_paid_movies (
  load_run_id TEXT NOT NULL,
  tmdb_id INTEGER NOT NULL,
  PRIMARY KEY (load_run_id, tmdb_id)
) WITHOUT ROWID;

CREATE TABLE us_paid_snapshot (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  load_run_id TEXT NOT NULL,
  movie_count INTEGER NOT NULL CHECK (movie_count > 0)
);
