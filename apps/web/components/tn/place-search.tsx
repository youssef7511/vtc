"use client";

import { useEffect, useId, useState } from "react";
import type { SearchPlaces } from "@/lib/tn/maps";
import type { Stop } from "@/lib/tn/model";

type Result = { query: string; places: Stop[]; error?: string };

export function PlaceSearch({ label, value, query, search, onChange, onSelect }: {
  label: string; value: string; query?: string; search: SearchPlaces;
  onChange: (text: string) => void; onSelect: (place: Stop) => void;
}) {
  const id = useId();
  const listId = `${id}-results`;
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [result, setResult] = useState<Result | null>(null);
  const text = query?.trim() ?? "";
  const current = open && text.length >= 2 && result?.query === text ? result : null;
  const places = current?.places ?? [];
  const expanded = places.length > 0;

  useEffect(() => {
    if (!open || text.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void search(text, controller.signal).then((places) => {
        if (!controller.signal.aborted) setResult({ query: text, places });
      }).catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setResult({ query: text, places: [], error: error instanceof Error ? error.message : "Recherche indisponible." });
        }
      });
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [open, search, text]);

  function close() {
    setOpen(false);
    setActiveIndex(-1);
  }

  function select(place: Stop) {
    close();
    onSelect(place);
  }

  return <div className="tn-place-search">
    <label htmlFor={id}>{label}
      <input id={id} type="search" role="combobox" aria-autocomplete="list" aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined}
        aria-activedescendant={places[activeIndex] ? `${listId}-${activeIndex}` : undefined}
        autoComplete="off" placeholder="Rue, quartier ou lieu" value={value} required maxLength={140}
        onFocus={() => setOpen(true)} onBlur={close}
        onChange={(event) => {
          setOpen(true);
          setActiveIndex(-1);
          setResult(null);
          onChange(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && open) {
            event.preventDefault();
            close();
          } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            if (!query) return;
            event.preventDefault();
            setOpen(true);
            if (expanded) setActiveIndex((index) => event.key === "ArrowDown"
              ? Math.min(index + 1, places.length - 1) : index <= 0 ? places.length - 1 : index - 1);
          } else if (event.key === "Enter" && places[activeIndex]) {
            event.preventDefault();
            select(places[activeIndex]);
          }
        }} />
    </label>
    {expanded && <div className="tn-place-results">
      <ul id={listId} role="listbox" aria-label={`Suggestions · ${label}`}>
        {places.map((place, index) => <li key={`${place.lng},${place.lat},${index}`} id={`${listId}-${index}`}
          role="option" aria-selected={activeIndex === index} onMouseDown={(event) => event.preventDefault()}
          onClick={() => select(place)}>{place.name}</li>)}
      </ul>
      <small>Données © OpenStreetMap</small>
    </div>}
    {current && !expanded && <p className="form-help" role="status">
      {current.error ?? "Aucun résultat dans le Île-de-France. Vous pouvez choisir un point sur la carte."}
    </p>}
  </div>;
}
