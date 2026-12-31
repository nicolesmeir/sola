"use client";

import { useEffect, useId, useState } from "react";
import { saveLocation, searchPlaces } from "@/app/(app)/stylist/actions";
import { Icon } from "@/components/ui/Icon";
import { placeLabel, type Place, type WeatherLocation } from "@/lib/stylist/types";

/**
 * The city SOLA uses for weather. Only the chosen city is stored and sent to the weather
 * service (Open-Meteo), never the phone's precise location.
 */
export function LocationPicker({ initial }: { initial: WeatherLocation | null }) {
  const [location, setLocation] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState("");
  const [places, setPlaces] = useState<Place[]>([]);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();

  // Debounced city search.
  useEffect(() => {
    if (!editing || query.trim().length < 2) return;
    const t = setTimeout(async () => {
      const res = await searchPlaces(query);
      if ("error" in res) setError(res.error);
      else {
        setError(null);
        setPlaces(res.places);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [query, editing]);

  async function choose(p: Place | null) {
    const res = await saveLocation(p ? { city: placeLabel(p), lat: p.lat, lon: p.lon } : null);
    if ("error" in res) return setError(res.error);
    setLocation(res.location);
    setEditing(false);
    setQuery("");
    setPlaces([]);
  }

  if (!editing) {
    return (
      <p className="flex flex-wrap items-center justify-center gap-x-2 text-body-sm text-on-surface-variant">
        <Icon name="partly_cloudy_day" size={16} className="text-blush-deep" />
        {location ? <>Weather for {location.city}</> : <>Add your city so SOLA can dress you for the weather</>}
        <button type="button" onClick={() => setEditing(true)} className="text-blush-ink underline underline-offset-4">
          {location ? "Change" : "Add city"}
        </button>
      </p>
    );
  }

  return (
    <div className="mx-auto w-full max-w-sm text-left">
      <label htmlFor={inputId} className="label-caps text-on-surface-variant">
        Your city
      </label>
      <div className="mt-2 flex gap-2">
        <input
          id={inputId}
          value={query}
          autoFocus
          maxLength={80}
          onChange={(e) => {
            setQuery(e.target.value);
            if (e.target.value.trim().length < 2) setPlaces([]);
          }}
          placeholder="e.g. Tel Aviv"
          className="min-w-0 flex-1 rounded-lg border border-outline-variant bg-surface-container-lowest px-4 py-2.5 text-body-md outline-none focus:border-blush-deep"
        />
        <button type="button" onClick={() => setEditing(false)} className="label-caps px-3 text-on-surface-variant">
          Cancel
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-body-sm text-error">
          {error}
        </p>
      )}
      {places.length > 0 && (
        <ul className="mt-2 overflow-hidden rounded-lg border border-surface-variant bg-surface-container-lowest">
          {places.map((p) => (
            <li key={`${p.lat},${p.lon}`}>
              <button type="button" onClick={() => void choose(p)} className="block w-full px-4 py-2.5 text-left text-body-sm hover:bg-blush-wash">
                {placeLabel(p)}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-[0.75rem] text-on-surface-variant">
        Only your city is used for weather, never your exact location. City search by{" "}
        <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer" className="underline">
          Open-Meteo
        </a>{" "}
        and{" "}
        <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer" className="underline">
          GeoNames
        </a>
        .
        {location && (
          <>
            {" "}
            <button type="button" onClick={() => void choose(null)} className="underline">
              Remove city
            </button>
          </>
        )}
      </p>
    </div>
  );
}
