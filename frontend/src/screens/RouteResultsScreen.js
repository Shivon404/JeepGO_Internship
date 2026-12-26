import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, View, Text, TextInput, Pressable, ScrollView, useWindowDimensions, Platform } from 'react-native';
import {
  MapPin, Navigation, ArrowUpDown, Search, Crosshair,
  ShoppingBag, Utensils, Bed, Landmark, Pill, CreditCard, ChevronLeft, ChevronRight, Bus, TrafficCone, Bookmark
} from 'lucide-react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import TopNav from '../components/TopNav';
import MapCanvas from '../components/MapCanvas';
import FareCalculator from '../components/FareCalculator';
import RouteCard from '../components/RouteCard';
import RouteSidebar from '../components/RouteSidebar';
import BookmarkSidebar from '../components/BookmarkSidebar';
import SettingScreen from './SettingScreen';
import MapLegend from '../components/MapLegend';
import { suggestPlaces, resolvePlace, searchPlaces, reverseGeocode, walkingPath } from '../services/places';
import { fetchPlan, fetchTerminals, fetchRoutesNearPin } from '../services/api';
import { tripTraffic } from '../services/traffic';
import { useAuth } from '../context/AuthContext';
import { saveBookmark } from '../services/auth';
import { C } from '../theme';

const CATEGORIES = [
  { key: 'terminals', label: 'Terminals', icon: Bus },
  { key: 'malls', label: 'Malls', icon: ShoppingBag },
  { key: 'restaurants', label: 'Restaurants', icon: Utensils },
  { key: 'hotels', label: 'Hotels', icon: Bed },
  { key: 'museums', label: 'Museums', icon: Landmark },
  { key: 'pharmacies', label: 'Pharmacies', icon: Pill },
  { key: 'atm', label: 'ATM', icon: CreditCard },
];

const initial = (p) => (p && typeof p === 'object' && p.lat != null ? { name: p.name, lat: p.lat, lng: p.lng } : null);
const LEG_COLORS = ['#3B7A57', '#D69E2E', '#7B4B94', '#DD6B20', '#1A73E8'];
const legFare = (l) => Number(l.base_fare) + Math.max(0, l.distance_km - 4) * (Number(l.per_km_rate) || 0);

function formatTrip(t) {
  const km = t.legs.reduce((s, l) => s + Number(l.distance_km), 0);
  const fare = t.legs.reduce((s, l) => s + legFare(l), 0);
  const mins = Math.round(t.minutes);
  const steps = [];
  t.legs.forEach((l, i) => {
    steps.push(`Walk ${Math.round(t.walks[i].meters)} m to board ${l.route_id}`);
    steps.push(`ride ${l.route_id} for ${l.distance_km} km`);
  });
  steps.push(`walk ${Math.round(t.walks[t.walks.length - 1].meters)} m to your destination`);

  return {
    code: t.legs.map((l) => l.route_id).join(' + '),
    name: t.legs.map((l) => l.route_name).join(' → '),
    fare: Math.round(fare * 100) / 100,
    mins,
    time: `${Math.round(mins * 0.85)}–${Math.round(mins * 1.2)} mins`,
    km: Math.round(km * 10) / 10,
    walk: Math.max(1, Math.round(t.walk_total_m / 80)),
    transfers: t.legs.length - 1,
    legs: t.legs.map((l, i) => ({
      route_id: l.route_id,
      coords: l.coords,
      km: Number(l.distance_km),
      color: LEG_COLORS[i % LEG_COLORS.length]
    })),
    walks: t.walks,
    stops: t.legs.flatMap((l) => [l.board, l.alight]),
    notes: steps.join(', ') + '.',
  };
}

function SearchSuggestion({ item, onPress }) {
  const [hovered, setHovered] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={{
        minHeight: 48,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderBottomWidth: 1,
        borderBottomColor: C.creamDeep,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: hovered ? '#f1f3f4' : C.creamLight,
      }}
    >
      <Search size={18} color={C.brown} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, fontWeight: '600', color: C.ink }}>{item.name}</Text>
        {!!item.address && (
          <Text style={{ fontSize: 11, color: C.brown }} numberOfLines={1}>{item.address}</Text>
        )}
      </View>
    </Pressable>
  );
}

function CategoryChip({ label, icon: Icon, active, onPress }) {
  const [hovered, setHovered] = useState(false);
  const on = active || hovered;

  return (
    <Pressable
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 14,
        paddingVertical: 6,
        borderRadius: 99,
        backgroundColor: on || pressed ? C.red : C.cream,
        borderWidth: 1,
        borderColor: on || pressed ? C.red : C.creamDeep,
        height: 34,
      })}
    >
      <Icon size={14} color={on ? C.cream : C.brown} />
      <Text style={{ fontSize: 12, fontWeight: '700', color: on ? C.cream : C.ink }}>
        {label}
      </Text>
    </Pressable>
  );
}

function PlaceField({ label, labelColor, value, placeholder, active, picking, pinColor, onChangeText, onFocus, onPickOnMap }) {
  const hot = active || picking;
  return (
    <View style={{
      flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 58,
      backgroundColor: C.cream, borderRadius: 12, borderWidth: 2,
      borderColor: hot ? pinColor : C.creamDeep, paddingHorizontal: 12, paddingVertical: 6,
    }}>
      <Pressable
        onPress={onPickOnMap}
        accessibilityLabel="Pick on map"
        hitSlop={8}
        style={{
          width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center',
          backgroundColor: picking ? pinColor : C.creamLight, borderWidth: 1, borderColor: picking ? pinColor : C.creamDeep,
        }}
      >
        <MapPin size={20} color={picking ? C.cream : pinColor} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 10, fontWeight: '800', letterSpacing: 0.8, color: labelColor }}>{label}</Text>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          onFocus={onFocus}
          placeholder={placeholder}
          placeholderTextColor="#8a8a8a"
          style={{ color: C.ink, fontSize: 14, fontWeight: '700', paddingVertical: 2, outlineStyle: 'none' }}
        />
      </View>
    </View>
  );
}

const EXPLORE_COLORS = ['#3B7A57', '#D69E2E', '#7B4B94', '#DD6B20', '#1A73E8', '#0F766E', '#B45309'];
const EMPTY_ROUTE = { coords: [], legs: [], walks: [], stops: [], traffic: [], terminals: [], padding: 60 };

// Identifies a trip (its jeepneys and where you board), used to remember its traffic result
const tkey = (r) => `${r.code}|${r.legs[0].coords[0].map((n) => n.toFixed(4)).join(',')}`;

// Adds the live traffic result to a trip: new minutes, a traffic badge and an arrival time
const withTraffic = (r, t) => {
  const mins = Math.max(1, r.mins + t.extraMin);
  return {
    ...r,
    mins,
    time: `${Math.round(mins * 0.9)}–${Math.round(mins * 1.15)} mins`,
    traffic: { level: t.level, extraMin: t.extraMin, arrive: new Date(Date.now() + mins * 60000) },
  };
};

export default function RouteResultsScreen({ start: s0, dest: d0, onHome }) {
  const { width } = useWindowDimensions();
  const wide = width >= 900;

  const [activeTab, setActiveTab] = useState('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const sidebarProgress = useRef(new Animated.Value(1)).current;

  const [start, setStart] = useState(initial(s0));
  const [dest, setDest] = useState(initial(d0));
  const [startText, setStartText] = useState(s0?.name || '');
  const [destText, setDestText] = useState(d0?.name || '');
  const [activeField, setActiveField] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [pickMode, setPickMode] = useState(null);

  const pinScale = useRef(new Animated.Value(0)).current;
  const explorePinScale = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (pickMode) {
      pinScale.setValue(0);
      Animated.spring(pinScale, { toValue: 1, friction: 5, tension: 80, useNativeDriver: true }).start();
    }
  }, [pickMode]);

  useEffect(() => {
    const animation = Animated.timing(sidebarProgress, {
      toValue: wide && sidebarCollapsed ? 0 : 1,
      duration: 240,
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [sidebarCollapsed, wide, sidebarProgress]);

  // ---- Bookmark: needs an account ----
  const { requireLogin, logout } = useAuth();
  const [saveState, setSaveState] = useState('idle');
  const [saveError, setSaveError] = useState('');

  const handleSaveTrip = async () => {
    if (!start || !dest || saveState === 'saving') return;
    if (!requireLogin()) return;
    setSaveState('saving');
    try {
      const res = await saveBookmark({ start, dest });
      setSaveState(res.already_saved ? 'already' : 'saved');
    } catch (e) {
      if (e.status === 401) logout();
      setSaveError(e.message || 'Could not save this trip.');
      setSaveState('error');
    }
    setTimeout(() => setSaveState('idle'), 2800);
  };

  const selectTab = (tab) => {
    setSidebarCollapsed(false);
    setActiveTab(tab);
  };

  const [fareType, setFareType] = useState('regular');
  const [routes, setRoutes] = useState([]);
  const [selected, setSelected] = useState(null);
  const [fallback, setFallback] = useState(null);
  const [loading, setLoading] = useState(false);

  const [searchedAreaActive, setSearchedAreaActive] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [terminals, setTerminals] = useState([]);
  const [focusTerminal, setFocusTerminal] = useState(null);
  useEffect(() => { fetchTerminals().then(setTerminals); }, []);

  const terminalMode = activeTab === 'routes' && searchQuery.toLowerCase().trim() === 'terminals';
  const terminalPins = useMemo(() => (terminalMode ? terminals : []), [terminalMode, terminals]);
  useEffect(() => { if (!terminalMode) setFocusTerminal(null); }, [terminalMode]);

  const [explorePick, setExplorePick] = useState(false);
  const [explorePin, setExplorePin] = useState(null);
  const [exploreRadius, setExploreRadius] = useState(500);
  const [exploreRoutes, setExploreRoutes] = useState([]);
  const [exploreLoading, setExploreLoading] = useState(false);
  const [exploreHighlight, setExploreHighlight] = useState(null);
  const [exploreNote, setExploreNote] = useState('');
  const exploreOn = activeTab === 'routes' && (explorePick || !!explorePin);

  useEffect(() => {
    if (explorePick) {
      explorePinScale.setValue(0);
      Animated.spring(explorePinScale, { toValue: 1, friction: 5, tension: 80, useNativeDriver: true }).start();
    }
  }, [explorePick]);

  useEffect(() => {
    if (!explorePin) { setExploreRoutes([]); return; }
    let cancelled = false;
    setExploreLoading(true);
    fetchRoutesNearPin(explorePin.lat, explorePin.lng, exploreRadius).then((rows) => {
      if (cancelled) return;
      setExploreRoutes(rows.map((r, i) => ({ ...r, color: EXPLORE_COLORS[i % EXPLORE_COLORS.length] })));
      setExploreLoading(false);
    });
    return () => { cancelled = true; };
  }, [explorePin?.lat, explorePin?.lng, exploreRadius]);

  const dropExplorePin = async (lat, lng, knownName) => {
    setExplorePin({ lat, lng, name: knownName || 'Dropped pin' });
    setExploreHighlight(null);
    if (!knownName) {
      const name = await reverseGeocode(lat, lng);
      if (name) setExplorePin((p) => (p && p.lat === lat && p.lng === lng ? { ...p, name } : p));
    }
  };

  const clearExplore = () => {
    setExplorePick(false); setExplorePin(null); setExploreHighlight(null); setExploreNote('');
  };

  const toggleExplorePin = () => {
    setExploreNote('');
    setPickMode(null);
    setSearchQuery(''); setSearchedAreaActive(false);
    setActiveTab('routes');
    setExplorePick((on) => !on);
  };

  const useMyLocation = () => {
    setExploreNote('');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setExploreNote('This browser cannot share your location. Tap the map instead.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => { setExplorePick(false); dropExplorePin(pos.coords.latitude, pos.coords.longitude, 'My location'); },
      () => setExploreNote('Could not get your location. Allow location access in the browser, or tap the map instead.'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const planFromPin = () => {
    if (!explorePin) return;
    setDest({ name: explorePin.name, lat: explorePin.lat, lng: explorePin.lng });
    setActiveTab('dashboard');
  };

  const exploreMap = useMemo(() => {
    if (!exploreOn || !explorePin) return null;
    return {
      center: { lat: explorePin.lat, lng: explorePin.lng },
      radius: exploreRadius,
      routes: exploreRoutes.map((r) => ({ route_id: r.route_id, color: r.color, lines: r.lines })),
      highlight: exploreHighlight,
    };
  }, [exploreOn, explorePin, exploreRadius, exploreRoutes, exploreHighlight]);

  useEffect(() => { setStartText(start?.name || ''); }, [start]);
  useEffect(() => { setDestText(dest?.name || ''); }, [dest]);

  const query = activeField === 'start' ? startText : activeField === 'dest' ? destText : '';
  const activePlace = activeField === 'start' ? start : activeField === 'dest' ? dest : null;
  useEffect(() => {
    if (!activeField || query.trim().length < 3 || query === activePlace?.name) {
      setSuggestions([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try { setSuggestions(await suggestPlaces(query, ctrl.signal)); }
      catch (e) { if (e.name !== 'AbortError') { console.warn('Place search failed:', e.message); setSuggestions([]); } }
    }, 700);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [activeField, query]);

  const choose = async (item) => {
    const field = activeField;
    setSuggestions([]);
    setActiveField(null);
    if (field === 'start') setStartText(item.name); else setDestText(item.name);
    const p = await resolvePlace(item);
    if (!p) return;
    if (field === 'start') setStart(p); else setDest(p);
  };

  useEffect(() => {
    setRoutes([]); setSelected(null); setFallback(null);
    if (!start || !dest) { setLoading(false); return; }
    let cancelled = false;
    (async () => {
      setLoading(true);
      const { itineraries, fallback: fb } = await fetchPlan(start.lat, start.lng, dest.lat, dest.lng, 3);
      if (cancelled) return;
      const options = itineraries.map(formatTrip);
      setRoutes(options);
      setSelected(options.length ? options[0].code : null);
      setFallback(options.length ? null : fb);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [start, dest]);

  const sel = routes.find((r) => r.code === selected) || null;
  const activeRoute = sel || routes[0] || { fare: 13, color: '#3B7A57' };

   // ---- Live traffic for the selected trip ----
  const [showTraffic, setShowTraffic] = useState(true);
  const [liveTraffic, setLiveTraffic] = useState({});
  const [trafficPending, setTrafficPending] = useState(null);
  const selKey = sel ? tkey(sel) : null;

  useEffect(() => {
    if (!sel) return;
    const key = tkey(sel);
    setTrafficPending(key);
    tripTraffic(sel.legs).then((t) => {
      setTrafficPending((p) => (p === key ? null : p));
      if (t) setLiveTraffic((prev) => ({ ...prev, [key]: t }));
    });
  }, [selKey]);

   // The list the cards show: the trip you selected gets its traffic result
  const shownRoutes = routes.map((r) => {
    const t = liveTraffic[tkey(r)];
    if (t) return withTraffic(r, t);
    return trafficPending === tkey(r) ? { ...r, trafficLoading: true } : r;
  });

  const fare = activeRoute.fare * (fareType === 'regular' ? 1 : 0.8);

  const walkList = useMemo(() => {
    if (sel) return sel.walks;
    if (fallback && start && dest) {
      const list = [];
      if (fallback.near_start) list.push({ from: start, to: fallback.near_start });
      if (fallback.near_dest) list.push({ from: fallback.near_dest, to: dest });
      return list;
    }
    return [];
  }, [sel, fallback, start, dest]);

  const [walkPaths, setWalkPaths] = useState([]);
  useEffect(() => {
    setWalkPaths([]);
    if (!walkList.length) return;
    let cancelled = false;
    Promise.all(walkList.map((w) => walkingPath(w.from, w.to))).then((paths) => {
      if (!cancelled) setWalkPaths(paths);
    });
    return () => { cancelled = true; };
  }, [walkList]);

  const mapRoute = useMemo(() => {
    const walks = walkList.map((w, i) => ({ from: w.from, to: w.to, coords: walkPaths[i] || null }));
    if (sel) {
      // Find the traffic status of the selected route
      const trafficInfo = liveTraffic[tkey(sel)];
      
      return {
        coords: [],
        legs: sel.legs.map((leg) => ({
          ...leg,
          // If traffic is Heavy, force the leg color to red (#A31621)
          color: (trafficInfo && trafficInfo.level === 'Heavy') 
            ? '#A31621' 
            : (trafficInfo && trafficInfo.level === 'Moderate') 
              ? '#D69E2E' 
              : leg.color
        })),
        walks,
        stops: sel.stops,
        traffic: [],
        terminals: [],
        padding: 60
      };
    }
    if (fallback && start && dest) {
      const stops = [fallback.near_start, fallback.near_dest].filter(Boolean);
      return { coords: [], legs: [], walks, stops, traffic: [], terminals: [], padding: 60 };
    }
    return { coords: [], legs: [], walks: [], stops: [], traffic: [], terminals: [], padding: 60 };
  }, [sel, fallback, start, dest, walkList, walkPaths, liveTraffic]);

  const markers = useMemo(
    () => ({
      start: start ? { lat: start.lat, lng: start.lng } : null,
      dest: dest ? { lat: dest.lat, lng: dest.lng } : null,
    }),
    [start, dest]
  );

  const handlePick = async (m) => {
    if (explorePick) {
      setExplorePick(false);
      dropExplorePin(m.lat, m.lng);
      return;
    }
    if (!pickMode) return;
    const mode = pickMode;
    setPickMode(null);
    const name = (await reverseGeocode(m.lat, m.lng)) || 'Pinned location';
    const p = { name, lat: m.lat, lng: m.lng };
    if (mode === 'start') setStart(p); else setDest(p);
  };

  const swap = () => { setStart(dest); setDest(start); };

  const handleSidebarSearchChange = (text) => {
    clearExplore();
    setSearchQuery(text);
    setSearchedAreaActive(text.length > 0);
  };

  const handleClearSearch = () => {
    clearExplore();
    setSearchQuery('');
    setSearchedAreaActive(false);
  };

  const handleSelectAreaDestination = async (venue) => {
    let lat = venue.lat ?? venue.latitude;
    let lng = venue.lng ?? venue.longitude;
    if (lat == null) {
      try {
        const found = await searchPlaces(`${venue.name}, ${venue.address || ''}`);
        if (found[0]) { lat = found[0].lat; lng = found[0].lng; }
      } catch (e) {}
    }
    if (lat != null) setDest({ name: venue.name, lat, lng });
    setActiveTab('dashboard');
  };

  const handleTerminalPick = (m) => {
    const t = terminals.find((x) => x.id === m.id);
    if (t) handleSelectAreaDestination({ ...t, address: t.area });
  };

  const nav = <TopNav active={activeTab} onSelectTab={selectTab} onHome={onHome} />;

  return (
    <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column', backgroundColor: C.cream, width: '100%', height: '100vh' }}>
      {activeTab === 'settings' ? (
        <View style={{ flex: 1 }}>
          <View style={{ width: wide ? 380 : '100%', borderRightWidth: 1, borderRightColor: C.creamDeep }}>
            {nav}
          </View>
          <SettingScreen />
        </View>
      ) : (
        <>
          <Animated.View
            style={{ width: wide ? sidebarProgress.interpolate({ inputRange: [0, 1], outputRange: [0, 380] }) : '100%', overflow: 'hidden', flexShrink: 0 }}
            pointerEvents={wide && sidebarCollapsed ? 'none' : 'auto'}
            accessibilityElementsHidden={wide && sidebarCollapsed}
            importantForAccessibility={wide && sidebarCollapsed ? 'no-hide-descendants' : 'auto'}
          >
            <Animated.View
              style={{
                flex: 1,
                transform: [{ translateX: wide ? sidebarProgress.interpolate({ inputRange: [0, 1], outputRange: [-380, 0] }) : 0 }],
                width: wide ? 380 : '100%',
                minWidth: wide ? 380 : '100%',
                maxWidth: wide ? 380 : '100%',
                backgroundColor: C.creamLight,
                borderRightWidth: 1,
                borderRightColor: C.creamDeep,
                flexShrink: 0,
              }}
            >
              {nav}

              <View style={{ flex: 1, minHeight: 0 }}>
                {activeTab === 'routes' && (
                  <RouteSidebar
                    exploreOn={exploreOn}
                    pinPicking={explorePick}
                    explore={{ pin: explorePin, radius: exploreRadius, routes: exploreRoutes, loading: exploreLoading, highlight: exploreHighlight }}
                    exploreNote={exploreNote}
                    onTogglePin={toggleExplorePin}
                    onRadius={setExploreRadius}
                    onClearExplore={clearExplore}
                    onUseMyLocation={useMyLocation}
                    onHighlight={setExploreHighlight}
                    onPlanFromPin={planFromPin}
                    terminals={terminals}
                    focusTerminalId={focusTerminal}
                    onFocusTerminal={setFocusTerminal}
                    searchedAreaActive={searchedAreaActive}
                    searchQuery={searchQuery}
                    onSearchChange={handleSidebarSearchChange}
                    onClearSearch={handleClearSearch}
                    onSelectDestination={handleSelectAreaDestination}
                  />
                )}

                {activeTab === 'bookmark' && (
                  <BookmarkSidebar 
                    onSelectBookmark={(bookmarkStart, bookmarkDest) => {
                      setStart(bookmarkStart);
                      setDest(bookmarkDest);
                      setStartText(bookmarkStart.name);
                      setDestText(bookmarkDest.name);
                      setActiveTab('dashboard');
                    }} 
                  />
                )}

                {activeTab === 'dashboard' && (
                  <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 16 }}>
                    {/* START / DESTINATION CARD WITH INNER RELATIVE WRAPPER FOR SWAP BUTTON */}
                    <View style={{
                      backgroundColor: '#ffffff',
                      borderRadius: 18,
                      padding: 14,
                      borderWidth: 1,
                      borderColor: C.creamDeep,
                      shadowColor: '#000',
                      shadowOffset: { width: 0, height: 6 },
                      shadowOpacity: 0.12,
                      shadowRadius: 14,
                      elevation: 6,
                    }}>
                      <View style={{ position: 'relative', gap: 8 }}>
                        <PlaceField
                          label="FROM"
                          labelColor={C.green}
                          value={startText}
                          placeholder="Choose origin"
                          active={activeField === 'start'}
                          picking={pickMode === 'start'}
                          pinColor={C.green}
                          onChangeText={setStartText}
                          onFocus={() => setActiveField('start')}
                          onPickOnMap={() => setPickMode(pickMode === 'start' ? null : 'start')}
                        />
                        <PlaceField
                          label="TO"
                          labelColor={C.red}
                          value={destText}
                          placeholder="Choose where"
                          active={activeField === 'dest'}
                          picking={pickMode === 'dest'}
                          pinColor={C.red}
                          onChangeText={setDestText}
                          onFocus={() => setActiveField('dest')}
                          onPickOnMap={() => setPickMode(pickMode === 'dest' ? null : 'dest')}
                        />

                        {/* Overlapping Swap Button perfectly centered between FROM and TO fields */}
                        <Pressable
                          onPress={swap}
                          accessibilityLabel="Swap start and destination"
                          style={{
                            position: 'absolute',
                            right: 1,
                            top: '50%',
                            marginTop: -18,
                            width: 36,
                            height: 36,
                            borderRadius: 18,
                            backgroundColor: C.brown,
                            alignItems: 'center',
                            justifyContent: 'center',
                            borderWidth: 2,
                            borderColor: '#ffffff',
                            shadowColor: '#000',
                            shadowOffset: { width: 0, height: 2 },
                            shadowOpacity: 0.2,
                            shadowRadius: 4,
                            elevation: 5,
                            zIndex: 30,
                          }}
                        >
                          <ArrowUpDown size={16} color={C.cream} />
                        </Pressable>
                      </View>

                      {pickMode && (
                        <Text style={{ marginTop: 10, fontSize: 12, fontWeight: '700', color: pickMode === 'start' ? C.green : C.red }}>
                          Tap the map to set your {pickMode === 'start' ? 'start' : 'destination'}.
                        </Text>
                      )}

                      {activeField && suggestions.length > 0 && (
                        <View style={{ marginTop: 12, backgroundColor: C.creamLight, borderRadius: 10, borderWidth: 1, borderColor: C.creamDeep, overflow: 'hidden' }}>
                          {suggestions.map((item) => (
                            <SearchSuggestion key={item.id} item={item} onPress={() => choose(item)} />
                          ))}
                        </View>
                      )}

                      {start && dest && (
                        <Pressable
                          onPress={handleSaveTrip}
                          disabled={saveState === 'saving'}
                          style={({ hovered }) => ({
                            marginTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
                            paddingVertical: 10, borderRadius: 10, borderWidth: 1.5, borderColor: C.red,
                            backgroundColor: saveState === 'saved' || saveState === 'already' ? C.red
                              : hovered ? C.creamDeep : 'transparent',
                          })}
                        >
                          <Bookmark size={15} color={saveState === 'saved' || saveState === 'already' ? C.cream : C.red} />
                          <Text style={{
                            fontSize: 12, fontWeight: '800',
                            color: saveState === 'saved' || saveState === 'already' ? C.cream : C.red,
                          }}>
                            {saveState === 'saving' ? 'Saving...'
                              : saveState === 'saved' ? 'Saved to bookmarks'
                              : saveState === 'already' ? 'Already in your bookmarks'
                              : saveState === 'error' ? saveError
                              : 'Save this trip'}
                          </Text>
                        </Pressable>
                      )}

                    </View>

                    <FareCalculator type={fareType} onChange={setFareType} fare={fare} />
                    <View style={{ height: 1, backgroundColor: C.creamDeep }} />

                    <View style={{ gap: 10 }}>
                      <Text style={{ fontSize: 15, fontWeight: '800', color: C.ink }}>
                        {!start || !dest ? 'Choose a start and destination'
                          : loading ? 'Searching routes...'
                          : routes.length ? `${routes.length} Options Found`
                          : 'No jeepney trip found'}
                      </Text>

                      {!loading && !routes.length && fallback && (
                        <View style={{ backgroundColor: C.cream, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: C.creamDeep, gap: 6 }}>
                          <Text style={{ fontSize: 13, fontWeight: '800', color: C.ink }}>
                            No jeepney connects these two places.
                          </Text>
                          {fallback.near_start && (
                            <Text style={{ fontSize: 12, color: C.brown }}>
                              Nearest jeepney to your start: {fallback.near_start.route_id}, about {fallback.near_start.walk_m} m away.
                            </Text>
                          )}
                          {fallback.near_dest && (
                            <Text style={{ fontSize: 12, color: C.brown }}>
                              Nearest jeepney to your destination: {fallback.near_dest.route_id}, about {fallback.near_dest.walk_m} m away.
                            </Text>
                          )}
                        </View>
                      )}

                      { shownRoutes.map((r) => (
                        <RouteCard
                          key={r.code}
                          route={r}
                          active={r.code === activeRoute.code}
                          onPress={() => setSelected(r.code)}
                        />
                      ))}
                    </View>
                  </ScrollView>
                )}
              </View>
            </Animated.View>
          </Animated.View>

          {/* MAP CANVAS */}
          <View style={{ flex: 1, width: '100%', height: '100%', position: 'relative' }}>
            <MapCanvas
              route={exploreOn ? EMPTY_ROUTE : mapRoute}
              explore={exploreMap}
              markers={markers}
              onPick={handlePick}
              terminals={terminalPins}
              focusTerminal={focusTerminal}
              onTerminalPick={handleTerminalPick}
            />

            <MapLegend />
          </View>
        </>
      )}
    </View>
  );
}