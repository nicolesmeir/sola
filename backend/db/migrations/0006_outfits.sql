-- Outfit generation (PR F): weather location, outfit usage counters, weather snapshot.

-- The city the student chose for weather (never precise phone location). Coordinates are
-- the city's, from Open-Meteo geocoding, and are sent only to the weather API.
alter table profiles
  add column weather_city text check (char_length(weather_city) <= 120),
  add column weather_lat double precision check (weather_lat between -90 and 90),
  add column weather_lon double precision check (weather_lon between -180 and 180),
  add constraint profiles_weather_complete check (
    (weather_city is null and weather_lat is null and weather_lon is null)
    or (weather_city is not null and weather_lat is not null and weather_lon is not null)
  );

-- Usage counters for outfit generation ('outfit:' prefix), test runs kept apart.
alter table ai_usage_daily drop constraint ai_usage_daily_scope_check;
alter table ai_usage_daily add constraint ai_usage_daily_scope_check
  check (scope ~ '^(test:)?(tag:|outfit:)?(global|user:[0-9a-f-]{36})$');

-- What the weather was when SOLA styled the request (shown with the outfits).
alter table outfit_requests add column weather jsonb;
create index outfits_user_idx on outfits (user_id, created_at);
