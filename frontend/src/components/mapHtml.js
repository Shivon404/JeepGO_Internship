export function mapHtml(apiKey) {
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8" />
      <style>
        html, body, #map { height: 100%; margin: 0; padding: 0; }
      </style>
    </head>
    <body>
      <div id="map"></div>
      <script>
        // Reports errors from inside the map frame to the app's console as "[map] error ..."
        window.onerror = function (msg, src, line) {
          parent.postMessage(JSON.stringify({ type: 'error', msg: msg + ' (line ' + line + ')' }), '*');
        };
        // Google calls this function when it rejects the API key
        window.gm_authFailure = function () {
          parent.postMessage(JSON.stringify({ type: 'error', msg: 'Google Maps rejected the API key' }), '*');
        };
      </script>
      <script>
        var map = null;
        var polylines = [];
        var stopMarkers = [];
        var startMarker = null;
        var destMarker = null;
        var pending = [];
        var terminalMarkers = [];
        var infoWindow = null;
        var exploreObjs = [];
        var exploreCircle = null;
        var exploreKey = '';
        var trafficLayer = null;
        var currentTrafficState = false;

        var LEG_COLORS = ['#A31621', '#3B7A57', '#D69E2E', '#DD6B20'];

        const CUSTOM_MAP_STYLES = [
          { featureType: 'landscape', elementType: 'geometry', stylers: [{ color: '#f5efe6' }] },
          { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#b9d5e3' }] },
          { featureType: 'road.highway', elementType: 'geometry.fill', stylers: [{ color: '#ffffff' }] },
          { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#e6ded1' }] },
          { featureType: 'road.arterial', elementType: 'geometry.fill', stylers: [{ color: '#ffffff' }] },
          { featureType: 'road.arterial', elementType: 'geometry.stroke', stylers: [{ color: '#ebdcd0' }] },
          { featureType: 'road.local', elementType: 'geometry.fill', stylers: [{ color: '#fbf9f5' }] },
          { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#dedecc' }] },
          { featureType: 'poi.park', elementType: 'labels.text', stylers: [{ visibility: 'off' }] },
          { featureType: 'poi.business', stylers: [{ visibility: 'off' }] },
          { featureType: 'poi.attraction', stylers: [{ visibility: 'off' }] },
          { featureType: 'poi.medical', stylers: [{ visibility: 'off' }] },
          { featureType: 'poi.place_of_worship', stylers: [{ visibility: 'off' }] },
          { featureType: 'poi.school', stylers: [{ visibility: 'off' }] },
          { elementType: 'labels.text.fill', stylers: [{ color: '#7a6652' }] },
          { elementType: 'labels.text.stroke', stylers: [{ color: '#ffffff' }, { weight: 3 }] }
        ];

        function updateMapStyles(trafficOn) {
          if (!map) return;
          // When traffic is active, clear custom styles so Google's official traffic colors render cleanly
          map.setOptions({ styles: trafficOn ? [] : CUSTOM_MAP_STYLES });
        }

        function dot(color) {
          return {
            path: google.maps.SymbolPath.CIRCLE, scale: 9,
            fillColor: color, fillOpacity: 1, strokeColor: '#ffffff', strokeWeight: 2
          };
        }

        function createRouteBadgeIcon(routeId, color) {
          var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="56" height="22" viewBox="0 0 56 22">' +
            '<rect x="1" y="1" width="54" height="20" rx="10" fill="' + color + '" stroke="#ffffff" stroke-width="2"/>' +
            '<text x="28" y="15" fill="#ffffff" font-family="Arial, sans-serif" font-size="11" font-weight="bold" text-anchor="middle">' + routeId + '</text>' +
            '</svg>';
          return {
            url: 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg),
            scaledSize: new google.maps.Size(56, 22),
            anchor: new google.maps.Point(28, 11)
          };
        }

        function setMarker(existing, pos, color) {
          if (existing) { existing.setMap(null); }
          if (!pos) { return null; }
          return new google.maps.Marker({ position: { lat: pos.lat, lng: pos.lng }, map: map, icon: dot(color) });
        }

        function clearRoute() {
          polylines.forEach(function (p) { p.setMap(null); });
          polylines = [];
          stopMarkers.forEach(function (m) { m.setMap(null); });
          stopMarkers = [];
        }

        // ---- Terminal pins ----
        function terminalIcon(active) {
          var fill = active ? '#A31621' : '#202124';
          var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="34" height="42" viewBox="0 0 34 42">' +
            '<path d="M17 1C8.7 1 2 7.6 2 15.8 2 26.5 17 41 17 41s15-14.5 15-25.2C32 7.6 25.3 1 17 1z" fill="' + fill + '" stroke="#ffffff" stroke-width="2"/>' +
            '<rect x="9" y="8" width="16" height="12" rx="3" fill="#ffffff"/>' +
            '<rect x="11" y="10" width="12" height="5" rx="1" fill="' + fill + '"/>' +
            '<circle cx="13" cy="22" r="1.8" fill="#ffffff"/><circle cx="21" cy="22" r="1.8" fill="#ffffff"/>' +
            '</svg>';
          return {
            url: 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg),
            scaledSize: new google.maps.Size(34, 42),
            anchor: new google.maps.Point(17, 41)
          };
        }

        function terminalInfo(t) {
          var box = document.createElement('div');
          box.style.cssText = 'font-family: Arial, sans-serif; max-width: 240px; padding: 2px;';
          function line(text, css) {
            var d = document.createElement('div');
            d.style.cssText = css;
            d.textContent = text;
            box.appendChild(d);
          }
          line(t.name, 'font-weight:800;font-size:14px;color:#202124;');
          if (t.area) { line(t.area, 'font-size:12px;color:#7a6652;margin-top:2px;'); }
          if (t.termini && t.termini.length) {
            line('Starts / ends here: ' + t.termini.join(', '), 'font-size:12px;color:#A31621;font-weight:700;margin-top:8px;');
          }
          var passing = (t.codes || []).filter(function (c) { return (t.termini || []).indexOf(c) === -1; });
          if (passing.length) {
            var more = passing.length > 10 ? ' +' + (passing.length - 10) + ' more' : '';
            line('Also passes: ' + passing.slice(0, 10).join(', ') + more, 'font-size:12px;color:#202124;margin-top:4px;');
          }
          var btn = document.createElement('button');
          btn.textContent = 'Set as destination';
          btn.style.cssText = 'margin-top:10px;width:100%;padding:8px 10px;border:0;border-radius:8px;background:#A31621;color:#fff;font-weight:800;font-size:12px;cursor:pointer;';
          btn.onclick = function () {
            parent.postMessage(JSON.stringify({ type: 'terminal', id: t.id }), '*');
          };
          box.appendChild(btn);
          return box;
        }

        function openTerminal(marker, t) {
          if (!infoWindow) { infoWindow = new google.maps.InfoWindow(); }
          infoWindow.setContent(terminalInfo(t));
          infoWindow.open({ map: map, anchor: marker });
        }

        // ---- Pin radius ("explore") ----
        function pinIcon() {
          var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="36" height="46" viewBox="0 0 36 46">' +
            '<path d="M18 1C9 1 2 8 2 16.8 2 28.5 18 45 18 45s16-16.5 16-28.2C34 8 27 1 18 1z" fill="#A31621" stroke="#ffffff" stroke-width="2.5"/>' +
            '<circle cx="18" cy="17" r="6.5" fill="#ffffff"/></svg>';
          return {
            url: 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg),
            scaledSize: new google.maps.Size(36, 46),
            anchor: new google.maps.Point(18, 45)
          };
        }

        function clearExplore() {
          exploreObjs.forEach(function (o) { o.setMap(null); });
          exploreObjs = [];
          exploreCircle = null;
        }

        // Draws the radius circle, the part of each route inside it (with its code badge), and the pin
        function drawExplore(d) {
          clearExplore();
          if (!d || !d.center) { exploreKey = ''; return; }
          var center = { lat: d.center.lat, lng: d.center.lng };

          exploreCircle = new google.maps.Circle({
            map: map, center: center, radius: d.radius, clickable: false,
            strokeColor: '#A31621', strokeOpacity: 0.9, strokeWeight: 2,
            fillColor: '#A31621', fillOpacity: 0.08
          });
          exploreObjs.push(exploreCircle);

          (d.routes || []).forEach(function (r, i) {
            var lit = d.highlight === r.route_id;
            var dim = d.highlight && !lit;   // when one route is selected, the others fade
            (r.lines || []).forEach(function (line, k) {
              var path = line.map(function (c) { return { lat: c[0], lng: c[1] }; });
              exploreObjs.push(new google.maps.Polyline({
                path: path, map: map, clickable: false,
                strokeColor: r.color, strokeOpacity: dim ? 0.25 : 0.95,
                strokeWeight: lit ? 8 : 5, zIndex: lit ? 50 : 10
              }));
              if (k === 0 && path.length) {
                exploreObjs.push(new google.maps.Marker({
                  position: path[Math.floor(path.length / 2)], map: map, clickable: false,
                  icon: createRouteBadgeIcon(r.route_id, r.color),
                  opacity: dim ? 0.4 : 1, zIndex: lit ? 3500 : 2500 + i
                }));
              }
            });
          });

          exploreObjs.push(new google.maps.Marker({
            position: center, map: map, clickable: false, zIndex: 4000, icon: pinIcon()
          }));

          var key = center.lat + ',' + center.lng + ',' + d.radius;
          if (key !== exploreKey) {   // zoom to the circle only when the pin or radius changed
            exploreKey = key;
            map.fitBounds(exploreCircle.getBounds(), 40);
          }
        }

        // The app sends messages to this frame; this decides what to draw for each kind
        function handle(data) {
          if (data.type === 'route' && data.route) {
            clearRoute();
            var legs = [];
            if (data.route.legs && data.route.legs.length) {
              legs = data.route.legs;
            } else if (data.route.coords && data.route.coords.length) {
              legs = [{ coords: data.route.coords, color: '#A31621' }];
            }
            var bounds = new google.maps.LatLngBounds();
            var any = false;

            legs.forEach(function (leg, index) {
              var path = leg.coords.map(function (c) { return { lat: c[0], lng: c[1] }; });
              
              // Prioritize leg.color passed directly from the screen state
              var legColor = leg.color || LEG_COLORS[index % LEG_COLORS.length] || '#A31621';

              polylines.push(new google.maps.Polyline({
                path: path, 
                strokeColor: legColor, 
                strokeOpacity: 0.9, 
                strokeWeight: 6, 
                map: map
              }));

              // Draw badge at the midpoint of the jeepney route segment
              if (leg.route_id && leg.coords.length) {
                var midIndex = Math.floor(leg.coords.length / 2);
                var midCoord = leg.coords[midIndex];
                if (midCoord) {
                  stopMarkers.push(new google.maps.Marker({
                    position: { lat: midCoord[0], lng: midCoord[1] },
                    map: map,
                    icon: createRouteBadgeIcon(leg.route_id, legColor),
                    zIndex: 2000 + index
                  }));
                }
              }

              path.forEach(function (p) { bounds.extend(p); });
              any = true;
            });

            // Walking paths: thick blue dashed line
            (data.route.walks || []).forEach(function (w) {
              if (!w.from || !w.to) return;
              var a = { lat: w.from.lat, lng: w.from.lng };
              var b = { lat: w.to.lat, lng: w.to.lng };
              var wp = (w.coords && w.coords.length > 1)
                ? w.coords.map(function (c) { return { lat: c[0], lng: c[1] }; })
                : [a, b];

              polylines.push(new google.maps.Polyline({
                path: wp,
                strokeColor: '#1A73E8',
                strokeOpacity: 0,
                strokeWeight: 5,
                map: map,
                icons: [{
                  icon: {
                    path: 'M 0,-2 0,2',
                    strokeColor: '#1A73E8',
                    strokeOpacity: 1,
                    strokeWeight: 4,
                    scale: 1.5
                  },
                  offset: '0',
                  repeat: '12px'
                }]
              }));
              wp.forEach(function (p) { bounds.extend(p); });
              any = true;
            });

            (data.route.stops || []).forEach(function (s) {
              if (!s) { return; }
              stopMarkers.push(new google.maps.Marker({
                position: { lat: s.lat, lng: s.lng }, map: map,
                icon: { path: google.maps.SymbolPath.CIRCLE, scale: 6, fillColor: '#ffffff',
                        fillOpacity: 1, strokeColor: '#202124', strokeWeight: 2.5 }
              }));
            });

            if (any) { map.fitBounds(bounds, 60); }
          } else if (data.type === 'markers') {
            startMarker = setMarker(startMarker, data.start, '#2F855A');
            destMarker = setMarker(destMarker, data.dest, '#A31621');
            if (data.start && data.dest && !polylines.length) {
              var b = new google.maps.LatLngBounds();
              b.extend(data.start); b.extend(data.dest);
              map.fitBounds(b, 80);
            } else if (data.start && !data.dest) {
              map.panTo(data.start);
            } else if (data.dest && !data.start) {
              map.panTo(data.dest);
            }
          } else if (data.type === 'terminals') {
            terminalMarkers.forEach(function (m) { m.setMap(null); });
            terminalMarkers = [];
            if (infoWindow) { infoWindow.close(); }
            var items = data.items || [];
            var tb = new google.maps.LatLngBounds();
            var focusMarker = null;
            var focusItem = null;
            items.forEach(function (t) {
              var isFocus = data.focus === t.id;
              var m = new google.maps.Marker({
                position: { lat: t.lat, lng: t.lng }, map: map,
                icon: terminalIcon(isFocus), zIndex: isFocus ? 3000 : 1500, title: t.name
              });
              m.addListener('click', function () { openTerminal(m, t); });
              terminalMarkers.push(m);
              tb.extend({ lat: t.lat, lng: t.lng });
              if (isFocus) { focusMarker = m; focusItem = t; }
            });
            if (focusMarker) {
              map.panTo(focusMarker.getPosition());
              map.setZoom(16);
              openTerminal(focusMarker, focusItem);
            } else if (items.length) {
              map.fitBounds(tb, 80);
            }
          } else if (data.type === 'explore') {
            drawExplore(data.data);
          } else if (data.type === 'traffic') {
            currentTrafficState = !!data.on;
            updateMapStyles(currentTrafficState);
            // Google's live traffic overlay: it colours roads green, orange or red
            if (data.on) {
              if (!trafficLayer) { trafficLayer = new google.maps.TrafficLayer(); }
              trafficLayer.setMap(map);
            } else if (trafficLayer) {
              trafficLayer.setMap(null);
            }
          } else if (data.type === 'fly') {
            map.panTo({ lat: data.lat, lng: data.lng });
            map.setZoom(15);
          }
        }

        function initMap() {
          map = new google.maps.Map(document.getElementById('map'), {
            center: { lat: 10.3157, lng: 123.8854 },
            zoom: 13,
            clickableIcons: false,
            mapTypeControl: false,
            styles: CUSTOM_MAP_STYLES
          });

          map.addListener('click', function (ev) {
            parent.postMessage(JSON.stringify({ type: 'pick', lat: ev.latLng.lat(), lng: ev.latLng.lng() }), '*');
          });

          map.addListener('idle', function () {
            var c = map.getCenter();
            parent.postMessage(JSON.stringify({ type: 'move', lat: c.lat(), lng: c.lng() }), '*');
          });

          // Anything the app sent before the map was ready gets drawn now
          pending.forEach(handle);
          pending = [];
        }

        window.addEventListener('message', function (e) {
          try {
            var data = JSON.parse(e.data);
            if (!map) { pending.push(data); return; }
            handle(data);
          } catch (err) {
            parent.postMessage(JSON.stringify({ type: 'error', msg: String(err) }), '*');
          }
        });
      </script>
      <script async src="https://maps.googleapis.com/maps/api/js?key=${apiKey}&loading=async&callback=initMap"></script>
    </body>
    </html>
  `;
}