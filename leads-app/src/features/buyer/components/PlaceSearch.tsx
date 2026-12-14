"use client";

import { useRef, useState, type FormEvent } from "react";
import { Icon } from "@/components/ui/Icon";
import { ApiError, buyerPlaces } from "@/lib/api";
import type { FoundPlace } from "../types";

/** Finds a place in the city by name, on Enter: the free map service does not allow search while typing. */
export function PlaceSearch({ city, onChoose }: { city: string; onChoose: (p: FoundPlace) => void }) {
  const [text, setText] = useState("");
  const [places, setPlaces] = useState<FoundPlace[] | null>(null);
  const [note, setNote] = useState("");
  const call = useRef(0);

  const close = () => {
    call.current++;
    setPlaces(null);
    setNote("");
  };
  async function submit(e: FormEvent) {
    e.preventDefault();
    const q = text.trim();
    if (q.length < 2) return;
    const id = ++call.current;
    setPlaces(null);
    setNote("Searching…");
    try {
      const r = await buyerPlaces(city, q);
      if (id !== call.current) return;
      setPlaces(r.places);
      setNote(r.places.length ? "" : `Nothing found for “${q}”.`);
    } catch (err) {
      if (id === call.current) setNote(err instanceof ApiError ? err.message : "Could not search. Please try again.");
    }
  }

  return (
    <form className="b-place" role="search" onSubmit={submit} onKeyDown={(e) => e.key === "Escape" && close()}>
      <label className="b-nsearch">
        <Icon name="search" size={17} strokeWidth={2.2} />
        <input
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            close();
          }}
          maxLength={60}
          enterKeyHint="search"
          placeholder="Find a place, e.g. Centaurus"
          aria-label="Find a place on the map"
        />
        <button type="submit" className="b-btn k sm">
          Find
        </button>
      </label>
      {(note || places?.length) && (
        <div className="drop">
          {note && <p role="status">{note}</p>}
          {places?.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setText(p.name);
                close();
                onChoose(p);
              }}
            >
              <Icon name="pin" size={16} strokeWidth={2.2} />
              <span>
                <b>{p.name}</b>
                <small>{p.sub}</small>
              </span>
            </button>
          ))}
        </div>
      )}
    </form>
  );
}
