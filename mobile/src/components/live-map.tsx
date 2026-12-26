import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { WebView } from 'react-native-webview';

import type { OutdoorRoute } from '@/lib/outdoor';
import { useColors } from '@/providers/theme';

const MAX_POINTS = 800;

/** Same shape with at most ~MAX_POINTS, keeping both ends of every stretch. */
function thinned(route: OutdoorRoute): OutdoorRoute {
  const stretches = route.filter((s) => s.length > 0);
  const step = Math.ceil(stretches.reduce((sum, s) => sum + s.length, 0) / MAX_POINTS);
  return step <= 1 ? stretches : stretches.map((s) => s.filter((_, i) => i % step === 0 || i === s.length - 1));
}

/**
 * Free interactive map for Android (and iPhones without Apple Maps in expo-maps): MapLibre GL with
 * OpenStreetMap data from OpenFreeMap's dark style (free, no API key, no usage limits). Draws the route in amber, shows the user's
 * position and, in `follow` mode, keeps the camera on the latest point like the iPhone recorder.
 */
export function LiveMap({ route, user, follow = false, bottomInset = 0, style }: {
  route: OutdoorRoute;
  /** Current position [lat, lng] when known (before the first GPS point of a recording). */
  user?: [number, number] | null;
  /** Keep the camera on the latest point; otherwise the whole route is fitted once. */
  follow?: boolean;
  /** Space covered by an overlapping panel at the bottom (keeps the attribution visible). */
  bottomInset?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useColors();
  const web = useRef<ComponentRef<typeof WebView>>(null);
  const [ready, setReady] = useState(false);
  // Only when the route moves, not on every tick of the clock; a long one goes with fewer points.
  const payload = useMemo(() => JSON.stringify({ route: thinned(route), user: user ?? null, follow }), [route, user, follow]);

  useEffect(() => {
    if (ready) web.current?.injectJavaScript(`window.updateMap(${payload}); true;`);
  }, [payload, ready]);

  return (
    <View style={[{ overflow: 'hidden', backgroundColor: colors.surface }, style]}>
      <WebView
        ref={web}
        originWhitelist={['*']}
        source={{ html: html(colors.volt, colors.route, colors.surface, bottomInset), baseUrl: 'https://fitgen.pro' }}
        onLoadEnd={() => { setReady(true); web.current?.injectJavaScript(`window.updateMap(${payload}); true;`); }}
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.surface }]}
        containerStyle={{ backgroundColor: colors.surface }}
        javaScriptEnabled
        scrollEnabled={false}
        overScrollMode="never"
        setBuiltInZoomControls={false}
        accessibilityLabel="Mapa do trajeto"
      />
    </View>
  );
}

const html = (accent: string, route: string, background: string, bottomInset: number) => `<!doctype html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css">
<script src="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js"></script>
<style>
  html, body, #map { margin: 0; height: 100%; background: ${background}; }
  .maplibregl-ctrl-attrib { background: rgba(0,0,0,.7) !important; font: 9px sans-serif; }
  .maplibregl-ctrl-attrib a { color: #a3a3a3 !important; }
  .maplibregl-ctrl-attrib-button { filter: invert(1); }
  .maplibregl-ctrl-bottom-right, .maplibregl-ctrl-bottom-left { bottom: ${bottomInset}px; }
  .me { width: 18px; height: 18px; border-radius: 50%; background: ${accent}; border: 3px solid #ffffff; box-shadow: 0 0 0 6px ${accent}40; }
</style>
</head><body><div id="map"></div>
<script>
  var map = new maplibregl.Map({
    container: 'map', style: 'https://tiles.openfreemap.org/styles/dark',
    center: [-47.93, -15.78], zoom: 3, attributionControl: { compact: true }, pitchWithRotate: false, dragRotate: false
  });
  var loaded = false, pending = null, me = null, fitted = false, located = false;
  map.on('load', function () {
    map.addSource('route', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'route', type: 'line', source: 'route',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '${route}', 'line-width': 6 } });
    loaded = true;
    if (pending) window.updateMap(pending);
  });
  window.updateMap = function (data) {
    if (!loaded) { pending = data; return; }
    var lines = data.route.filter(function (s) { return s.length > 1; }).map(function (s) {
      return { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: s.map(function (p) { return [p[1], p[0]]; }) } };
    });
    map.getSource('route').setData({ type: 'FeatureCollection', features: lines });
    var lastSeg = data.route[data.route.length - 1];
    var last = lastSeg ? lastSeg[lastSeg.length - 1] : null;
    var here = last ? [last[1], last[0]] : (data.user ? [data.user[1], data.user[0]] : null);
    if (here) {
      if (!me) { var el = document.createElement('div'); el.className = 'me'; me = new maplibregl.Marker({ element: el }).setLngLat(here).addTo(map); }
      else me.setLngLat(here);
    }
    if (data.follow && here) {
      if (located) map.easeTo({ center: here, duration: 600 });
      else map.jumpTo({ center: here, zoom: 16 });
      located = true;
    } else if (!data.follow && !fitted) {
      var all = [].concat.apply([], data.route.map(function (s) { return s.map(function (p) { return [p[1], p[0]]; }); }));
      if (all.length > 1) {
        var b = all.reduce(function (acc, p) { return acc.extend(p); }, new maplibregl.LngLatBounds(all[0], all[0]));
        map.fitBounds(b, { padding: 32, duration: 0 }); fitted = true;
      } else if (here) { map.jumpTo({ center: here, zoom: 16 }); fitted = true; }
    }
  };
</script></body></html>`;
