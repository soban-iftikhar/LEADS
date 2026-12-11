"use client";

import dynamic from "next/dynamic";

/** Leaflet only loads in the browser, and only on the map view (DESIGN_GUIDE 9). */
export const MapSplitLazy = dynamic(() => import("./MapSplit").then((m) => m.MapSplit), {
  ssr: false,
  loading: () => <div className="b-mapbox" aria-busy="true" />,
});
