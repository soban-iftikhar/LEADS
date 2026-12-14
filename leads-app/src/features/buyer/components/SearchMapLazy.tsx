"use client";

import dynamic from "next/dynamic";

/** Leaflet needs the browser, so the map is never rendered on the server. */
export const SearchMapLazy = dynamic(() => import("./SearchMap").then((m) => m.SearchMap), { ssr: false, loading: () => <div className="b-smap" aria-busy="true" /> });
