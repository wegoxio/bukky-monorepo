'use client';

import L from 'leaflet';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { useEffect, useMemo } from 'react';

type Props = {
  latitude: number;
  longitude: number;
  onChange: (latitude: number, longitude: number) => void;
  zoom?: number;
};

const DEFAULT_ZOOM = 16;

export default function BukkyLocationMap({
  latitude,
  longitude,
  onChange,
  zoom = DEFAULT_ZOOM,
}: Props) {
  const marker = useMemo(
    () =>
      L.divIcon({
        className: 'bukky-map-marker-shell',
        html: '<span class="bukky-map-marker"><span></span></span>',
        iconSize: [30, 36],
        iconAnchor: [15, 34],
      }),
    [],
  );

  return (
    <div className="bukky-location-map relative h-[300px] overflow-hidden rounded-2xl border border-border">
      <MapContainer
        center={[latitude, longitude]}
        zoom={zoom}
        scrollWheelZoom
        className="h-full w-full"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />
        <MapSync latitude={latitude} longitude={longitude} zoom={zoom} />
        <MapInteraction onChange={onChange} />
        <Marker
          position={[latitude, longitude]}
          icon={marker}
          draggable
          eventHandlers={{
            dragend: (event) => {
              const position = event.target.getLatLng();
              onChange(position.lat, position.lng);
            },
          }}
        />
      </MapContainer>
      <div className="pointer-events-none absolute left-3 top-3 z-[500] rounded-xl border border-white/60 bg-white/90 px-3 py-2 text-xs font-semibold text-[#6f35d6] shadow-lg backdrop-blur">
        Haz clic o arrastra el marcador
      </div>
    </div>
  );
}

function MapSync({
  latitude,
  longitude,
  zoom,
}: {
  latitude: number;
  longitude: number;
  zoom: number;
}) {
  const map = useMap();
  useEffect(() => {
    map.invalidateSize();
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    map.setView([latitude, longitude], zoom, { animate: !reduced });
  }, [latitude, longitude, zoom, map]);
  return null;
}

function MapInteraction({ onChange }: { onChange: Props['onChange'] }) {
  useMapEvents({ click: (event) => onChange(event.latlng.lat, event.latlng.lng) });
  return null;
}
