import React, { useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView } from 'react-native';
import { Search, X, Navigation, MapPin, Bus, Crosshair } from 'lucide-react-native';
import { C } from '../theme';

const RADII = [
  { m: 300, label: '300 m' },
  { m: 500, label: '500 m' },
  { m: 1000, label: '1 km' },
];
const walkMin = (m) => Math.max(1, Math.round(m / 80)); // people walk about 80 m per minute

function CodeBadge({ code, strong }) {
  return (
    <View style={{
      backgroundColor: strong ? C.red : C.creamLight,
      borderWidth: 1, borderColor: strong ? C.red : C.creamDeep,
      borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3,
    }}>
      <Text style={{ fontSize: 11, fontWeight: '800', color: strong ? '#FFFFFF' : C.ink }}>{code}</Text>
    </View>
  );
}

function TerminalCard({ t, focused, onFocus, onGo }) {
  const passing = (t.codes || []).filter((c) => !(t.termini || []).includes(c));
  const shown = passing.slice(0, 8);
  return (
    <View style={{
      backgroundColor: C.cream, borderRadius: 14, overflow: 'hidden',
      borderWidth: focused ? 2 : 1, borderColor: focused ? C.red : C.creamDeep,
    }}>
      <Pressable onPress={() => onFocus(t.id)} style={{ padding: 14, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' }}>
            <Bus size={18} color={C.cream} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 14, fontWeight: '800', color: C.ink }}>{t.name}</Text>
            {!!t.area && <Text style={{ fontSize: 12, fontWeight: '500', color: C.brown }}>{t.area}</Text>}
          </View>
        </View>

        {t.termini.length > 0 && (
          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: 10, fontWeight: '800', letterSpacing: 0.6, color: C.brown }}>STARTS / ENDS HERE</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {t.termini.map((c) => <CodeBadge key={c} code={c} strong />)}
            </View>
          </View>
        )}

        {shown.length > 0 && (
          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: 10, fontWeight: '800', letterSpacing: 0.6, color: C.brown }}>ALSO PASSES</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {shown.map((c) => <CodeBadge key={c} code={c} />)}
              {passing.length > shown.length && (
                <Text style={{ fontSize: 11, fontWeight: '700', color: C.brown, alignSelf: 'center' }}>
                  +{passing.length - shown.length} more
                </Text>
              )}
            </View>
          </View>
        )}

        {t.codes.length === 0 && (
          <Text style={{ fontSize: 12, color: C.brown }}>No active routes are loaded for this terminal yet.</Text>
        )}
      </Pressable>

      <View style={{ paddingHorizontal: 14, paddingBottom: 14 }}>
        <Pressable
          onPress={() => onGo(t)}
          style={({ pressed }) => ({
            flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
            backgroundColor: pressed ? C.marigold : C.red,
            paddingVertical: 10, paddingHorizontal: 16, borderRadius: 10, alignSelf: 'stretch',
          })}
        >
          <Navigation size={14} color={C.cream} />
          <Text style={{ fontSize: 12, fontWeight: '800', color: C.cream }}>View Jeepney Route</Text>
        </Pressable>
      </View>
    </View>
  );
}

// Shown while the pin tool is on: instructions, radius choice, and routes found inside the circle
function ExplorePanel({ picking, pin, radius, routes, loading, note, highlight, onRadius, onClear, onMyLocation, onHighlight, onPlan }) {
  const radiusLabel = (RADII.find((r) => r.m === radius) || { label: `${radius} m` }).label;
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 12, paddingBottom: 16 }}>
      {(picking || !pin) && (
        <View style={{
          backgroundColor: C.cream, borderRadius: 14, padding: 14, gap: 10,
          borderWidth: 2, borderColor: picking ? C.red : C.creamDeep,
        }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <MapPin size={18} color={C.red} />
            <Text style={{ fontSize: 14, fontWeight: '800', color: C.ink }}>
              {pin ? 'Tap the map to move the pin' : 'Drop a pin on the map'}
            </Text>
          </View>
          <Text style={{ fontSize: 12, color: C.brown, lineHeight: 17 }}>
            Tap anywhere on the map to see which jeepney routes pass within walking distance of that spot.
          </Text>
          <Pressable
            onPress={onMyLocation}
            style={({ pressed }) => ({
              flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
              paddingVertical: 10, borderRadius: 10, borderWidth: 1.5, borderColor: C.red,
              backgroundColor: pressed ? C.creamDeep : 'transparent',
            })}
          >
            <Crosshair size={14} color={C.red} />
            <Text style={{ fontSize: 12, fontWeight: '800', color: C.red }}>Use my location</Text>
          </Pressable>
          {!!note && <Text style={{ fontSize: 12, color: C.red, fontWeight: '700' }}>{note}</Text>}
        </View>
      )}

      {pin && (
        <View style={{ gap: 12 }}>
          {/* Unified Compact Card for Pin Location & Walking Radius to eliminate dead whitespace */}
          <View style={{
            backgroundColor: C.cream,
            borderRadius: 14,
            padding: 14,
            gap: 12,
            borderWidth: 1,
            borderColor: C.creamDeep,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 1 },
            shadowOpacity: 0.05,
            shadowRadius: 3,
            elevation: 1,
          }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <View style={{ gap: 2, flex: 1, paddingRight: 8 }}>
                <Text style={{ fontSize: 11, fontWeight: '800', letterSpacing: 0.5, color: C.brown }}>PIN LOCATION</Text>
                <Text style={{ fontSize: 14, fontWeight: '800', color: C.ink }} numberOfLines={2}>{pin.name}</Text>
              </View>
              <Pressable onPress={onClear} style={{ paddingVertical: 2, paddingHorizontal: 6 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: C.red }}>Clear</Text>
              </Pressable>
            </View>

            <View style={{ height: 1, backgroundColor: C.creamDeep }} />

            <View style={{ gap: 6 }}>
              <Text style={{ fontSize: 11, fontWeight: '800', letterSpacing: 0.5, color: C.brown }}>WALKING RADIUS</Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {RADII.map((r) => {
                  const on = r.m === radius;
                  return (
                    <Pressable
                      key={r.m}
                      onPress={() => onRadius(r.m)}
                      style={{
                        flex: 1,
                        paddingVertical: 7,
                        alignItems: 'center',
                        borderRadius: 10,
                        borderWidth: 1,
                        backgroundColor: on ? C.red : C.creamLight,
                        borderColor: on ? C.red : C.creamDeep,
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '700', color: on ? C.cream : C.ink }}>{r.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={{ fontSize: 11, color: C.brown, marginTop: 2 }}>About {walkMin(radius)} min on foot to the edge of the circle.</Text>
            </View>

            <Pressable
              onPress={onPlan}
              style={({ pressed }) => ({
                flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
                backgroundColor: pressed ? C.marigold : C.red, paddingVertical: 11, borderRadius: 10,
                marginTop: 2,
              })}
            >
              <Navigation size={14} color={C.cream} />
              <Text style={{ fontSize: 12, fontWeight: '800', color: C.cream }}>Plan a trip from here</Text>
            </Pressable>
          </View>

          <Text style={{ fontSize: 11, fontWeight: '800', color: C.brown, letterSpacing: 0.5, marginTop: 4 }}>
            {loading
              ? 'LOOKING FOR ROUTES...'
              : `${routes.length} ${routes.length === 1 ? 'ROUTE' : 'ROUTES'} WITHIN ${radiusLabel.toUpperCase()}`}
          </Text>

          {!loading && routes.length === 0 && (
            <Text style={{ fontSize: 13, color: C.brown }}>
              No active routes pass within {radiusLabel} of this pin. Try a bigger radius or move the pin.
            </Text>
          )}

          {routes.map((r) => {
            const on = highlight === r.route_id;
            return (
              <Pressable
                key={r.route_id}
                onPress={() => onHighlight(on ? null : r.route_id)}
                style={{
                  backgroundColor: C.cream, borderRadius: 14, padding: 12, gap: 6,
                  borderWidth: on ? 2 : 1, borderColor: on ? C.red : C.creamDeep,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ backgroundColor: r.color, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 }}>
                    <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 13 }}>{r.route_id}</Text>
                  </View>
                  <Text style={{ flex: 1, fontSize: 13, fontWeight: '700', color: C.ink }} numberOfLines={2}>{r.route_name}</Text>
                </View>
                <Text style={{ fontSize: 12, color: C.brown }}>
                  {r.distance_m < 15 ? 'Passes right at the pin' : `${r.distance_m} m away`} · {walkMin(r.distance_m)} min walk
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </ScrollView>
  );
}

export default function RouteSidebar({
  searchedAreaActive,
  searchQuery,
  onSearchChange,
  onClearSearch,
  onSelectDestination,
  terminals = [],
  focusTerminalId = null,
  onFocusTerminal,
  // pin / explore tool
  exploreOn = false,
  pinPicking = false,
  explore = null,
  exploreNote = '',
  onTogglePin,
  onRadius,
  onClearExplore,
  onUseMyLocation,
  onHighlight,
  onPlanFromPin,
}) {
  const [hoveredClose, setHoveredClose] = useState(false);
  const [hoveredPin, setHoveredPin] = useState(false);

  const areaResults = {
    malls: [
      { name: 'Ayala Center Cebu', address: 'Cardinal Rosales Ave', dist: '0.5 km' },
      { name: 'SM City Cebu', address: 'Juan Luna Ave Ext', dist: '1.2 km' },
      { name: 'JY Square Mall', address: 'Gorordo Ave', dist: '0.8 km' },
    ],
    restaurants: [
      { name: 'Abaseria Deli & Cafe', address: 'Casasidor St, Cebu City', dist: '0.4 km' },
      { name: 'House of Lechon', address: 'Gorordo Ave, Cebu City', dist: '0.6 km' },
      { name: 'STK ta Bay!', address: 'Camputhaw, Cebu City', dist: '1.1 km' },
    ],
    hotels: [
      { name: 'Waterfront Cebu City Hotel', address: 'Salinas Dr, Lahug', dist: '0.9 km' },
      { name: 'Seda Ayala Center Cebu', address: 'Cardinal Rosales Ave', dist: '0.5 km' },
      { name: 'Quest Hotel & Conference Center', address: 'Archbishop Reyes Ave', dist: '0.7 km' },
    ],
    museums: [
      { name: 'Museo Sugbo', address: 'M. J. Cuenco Ave', dist: '1.5 km' },
      { name: 'Casa Gorordo Museum', address: 'Eduardo Aboitiz St', dist: '1.8 km' },
      { name: 'Yap-San Diego Ancestral House', address: 'Mabini St', dist: '1.9 km' },
    ],
    pharmacies: [
      { name: 'Rose Pharmacy - Ayala', address: 'Ayala Center Cebu', dist: '0.5 km' },
      { name: 'Mercury Drug - Gorordo', address: 'Gorordo Ave', dist: '0.7 km' },
    ],
    atm: [
      { name: 'BPI ATM - Ayala Center', address: 'Level 1, Ayala Center', dist: '0.5 km' },
      { name: 'BDO ATM - JY Square', address: 'JY Square Mall', dist: '0.8 km' },
    ]
  };

  const normalizedQuery = (searchQuery || '').toLowerCase().trim();
  const terminalMode = normalizedQuery === 'terminals';
  let currentList = [];

  if (normalizedQuery && !terminalMode) {
    if (areaResults[normalizedQuery]) {
      currentList = areaResults[normalizedQuery];
    } else {
      currentList = Object.values(areaResults)
        .flat()
        .filter(item => item.name.toLowerCase().includes(normalizedQuery) || item.address.toLowerCase().includes(normalizedQuery));
    }
  }

  const showCloseButton = searchedAreaActive || searchQuery.length > 0 || exploreOn;

  const handleClearPress = () => {
    setHoveredClose(false);
    onClearSearch?.();
  };

  const tooltip = (text, left) => (
    <View style={{
      position: 'absolute', top: 38, left, backgroundColor: C.ink,
      paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, zIndex: 999, elevation: 10,
      shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 4,
      alignItems: 'center', justifyContent: 'center', minWidth: 48,
    }}>
      <Text style={{ color: C.cream, fontSize: 11, fontWeight: '700' }}>{text}</Text>
    </View>
  );

  return (
    <View style={{ flex: 1, padding: 16, gap: 14, backgroundColor: C.creamLight }}>
      <View style={{ gap: 12, zIndex: 50 }}>
        <Text style={{ fontSize: 18, fontWeight: '800', color: C.ink }}>Route Exploration</Text>

        <View style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: C.cream,
          borderRadius: 24,
          borderWidth: 1.5,
          borderColor: pinPicking ? C.red : C.creamDeep,
          paddingLeft: 16,
          paddingRight: 10,
          height: 48,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.08,
          shadowRadius: 4,
          elevation: 2,
        }}>
          <TextInput
            value={searchQuery}
            onChangeText={onSearchChange}
            placeholder="Search routes..."
            placeholderTextColor={C.brown}
            style={{
              flex: 1,
              color: C.ink,
              fontSize: 14,
              fontWeight: '600',
              outlineStyle: 'none',
              paddingVertical: 0
            }}
          />

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            {/* Pin button: turns on the "drop a pin" tool */}
            <View style={{ position: 'relative' }}>
              <Pressable
                onPress={onTogglePin}
                onHoverIn={() => setHoveredPin(true)}
                onHoverOut={() => setHoveredPin(false)}
                accessibilityLabel="Drop a pin to see nearby routes"
                hitSlop={6}
                style={{
                  padding: 6, borderRadius: 99, alignItems: 'center', justifyContent: 'center',
                  backgroundColor: pinPicking ? C.red : hoveredPin ? C.creamDeep : 'transparent',
                }}
              >
                <MapPin size={18} color={pinPicking ? C.cream : C.red} strokeWidth={2.2} />
              </Pressable>
              {hoveredPin && tooltip('Drop a pin', -22)}
            </View>

            <View style={{ padding: 6 }}>
              <Search size={18} color={C.brown} strokeWidth={2.2} />
            </View>

            {showCloseButton && (
              <View style={{ position: 'relative' }}>
                <Pressable
                  onPress={handleClearPress}
                  onHoverIn={() => setHoveredClose(true)}
                  onHoverOut={() => setHoveredClose(false)}
                  hitSlop={6}
                  style={({ pressed }) => ({
                    padding: 6,
                    borderRadius: 99,
                    backgroundColor: pressed ? C.creamDeep : 'transparent',
                    alignItems: 'center',
                    justifyContent: 'center'
                  })}
                >
                  <X size={18} color={C.red} strokeWidth={2.2} />
                </Pressable>
                {hoveredClose && tooltip('Close', -12)}
              </View>
            )}
          </View>
        </View>
      </View>

      <View style={{ height: 1, backgroundColor: C.creamDeep }} />

      {exploreOn ? (
        <ExplorePanel
          picking={pinPicking}
          pin={explore?.pin || null}
          radius={explore?.radius || 500}
          routes={explore?.routes || []}
          loading={!!explore?.loading}
          note={exploreNote}
          highlight={explore?.highlight || null}
          onRadius={onRadius}
          onClear={onClearExplore}
          onMyLocation={onUseMyLocation}
          onHighlight={onHighlight}
          onPlan={onPlanFromPin}
        />
      ) : !searchedAreaActive && !searchQuery ? (
        <View style={{ paddingVertical: 32, alignItems: 'center', gap: 10, paddingHorizontal: 12 }}>
          <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: C.cream, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.creamDeep }}>
            <MapPin size={24} color={C.red} />
          </View>
          <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink, textAlign: 'center', lineHeight: 18 }}>
            Select a category above, type in the search box, or press the pin button to see which routes pass near a spot.
          </Text>
        </View>
      ) : terminalMode ? (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 10, paddingBottom: 16 }}>
          <Text style={{ fontSize: 11, fontWeight: '800', color: C.brown, letterSpacing: 0.5 }}>
            TERMINAL DIRECTORY · {terminals.length} {terminals.length === 1 ? 'TERMINAL' : 'TERMINALS'}
          </Text>

          {terminals.length === 0 ? (
            <Text style={{ fontSize: 13, color: C.brown, paddingVertical: 12 }}>No terminals available yet.</Text>
          ) : (
            terminals.map((t) => (
              <TerminalCard
                key={t.id}
                t={t}
                focused={focusTerminalId === t.id}
                onFocus={(id) => onFocusTerminal?.(id)}
                onGo={(term) => onSelectDestination?.({ ...term, address: term.area })}
              />
            ))
          )}
        </ScrollView>
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 10, paddingBottom: 16 }}>
          <Text style={{ fontSize: 11, fontWeight: '800', color: C.brown, letterSpacing: 0.5 }}>
            {currentList.length} RESULTS FOR "{searchQuery.toUpperCase()}"
          </Text>

          {currentList.length === 0 ? (
            <Text style={{ fontSize: 13, color: C.brown, paddingVertical: 12 }}>No spots found matching your search.</Text>
          ) : (
            currentList.map((item) => (
              <View
                key={item.name}
                style={{
                  backgroundColor: C.cream,
                  borderRadius: 14,
                  padding: 14,
                  borderWidth: 1,
                  borderColor: C.creamDeep,
                  gap: 12,
                  shadowColor: '#000',
                  shadowOffset: { width: 0, height: 1 },
                  shadowOpacity: 0.05,
                  shadowRadius: 3,
                  elevation: 1,
                }}
              >
                <View style={{ gap: 2 }}>
                  <Text style={{ fontSize: 14, fontWeight: '800', color: C.ink }}>{item.name}</Text>
                  <Text style={{ fontSize: 12, fontWeight: '500', color: C.brown }}>
                    {item.address} • <Text style={{ fontWeight: '700', color: C.green }}>{item.dist}</Text>
                  </Text>
                </View>

                <Pressable
                  onPress={() => onSelectDestination?.(item)}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    backgroundColor: pressed ? C.marigold : C.red,
                    paddingVertical: 10,
                    paddingHorizontal: 16,
                    borderRadius: 10,
                    alignSelf: 'stretch',
                  })}
                >
                  <Navigation size={14} color={C.cream} />
                  <Text style={{ fontSize: 12, fontWeight: '800', color: C.cream }}>View Jeepney Route</Text>
                </Pressable>
              </View>
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}