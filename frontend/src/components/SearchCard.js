import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView } from 'react-native';
import { MapPin, Navigation, ArrowUpDown, Search, Map as MapIcon, Bookmark } from 'lucide-react-native';
import { suggestPlaces, resolvePlace, searchPlaces } from '../services/places';
import { C } from '../theme';

function Field({ icon: Icon, color, value, place, onChange, placeholder, focused, onFocus, onBlur }) {
  return (
    <View style={{ position: 'relative', zIndex: focused ? 100 : 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.creamLight, borderRadius: 12,
        borderWidth: 2, borderColor: focused ? C.marigold : C.creamDeep, paddingHorizontal: 12 }}>
        <Icon size={18} color={color} />
        {/* Added paddingRight: 48 so text never types under the swap button */}
        <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={C.brown}
          onFocus={onFocus} onBlur={() => setTimeout(onBlur, 200)}
          style={{ flex: 1, paddingVertical: 12, paddingLeft: 10, paddingRight: 48, color: C.ink, fontSize: 15, outlineStyle: 'none' }} />
      </View>
    </View>
  );
}

const resolveFirst = async (text) => {
  if (!text.trim()) return null;
  const r = await searchPlaces(text);
  return r[0] ? { name: r[0].name, lat: r[0].lat, lng: r[0].lng } : null;
};

export default function SearchCard({ wide, preset, onSearch, onPickMap, isBookmarked, onToggleBookmark }) {
  const [startText, setStartText] = useState('');
  const [startPlace, setStartPlace] = useState(null);
  const [startResults, setStartResults] = useState([]);

  const [destText, setDestText] = useState('');
  const [destPlace, setDestPlace] = useState(null);
  const [destResults, setDestResults] = useState([]);

  const [focus, setFocus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!preset) return;
    setStartPlace(preset.start); setStartText(preset.start?.name || '');
    setDestPlace(preset.dest); setDestText(preset.dest?.name || '');
  }, [preset]);

  // Fetch suggestions for Start
  useEffect(() => {
    if (!startText || (startPlace && startText === startPlace.name)) { setStartResults([]); return; }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try { setStartResults(await suggestPlaces(startText, ctrl.signal)); }
      catch (e) { if (e.name !== 'AbortError') setStartResults([]); }
    }, 500);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [startText, startPlace]);

  // Fetch suggestions for Destination
  useEffect(() => {
    if (!destText || (destPlace && destText === destPlace.name)) { setDestResults([]); return; }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try { setDestResults(await suggestPlaces(destText, ctrl.signal)); }
      catch (e) { if (e.name !== 'AbortError') setDestResults([]); }
    }, 500);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [destText, destPlace]);

  const swap = () => {
    setStartText(destText); setStartPlace(destPlace);
    setDestText(startText); setDestPlace(startPlace);
    setStartResults([]); setDestResults([]);
  };

  const handleBookmarkPress = async () => {
    const s = startPlace || (await resolveFirst(startText));
    const d = destPlace || (await resolveFirst(destText));
    if (!s || !d) {
      setError('Select a valid start and destination to save a bookmark.');
      return;
    }
    onToggleBookmark?.(s, d);
  };

  const submit = async () => {
    setError(null);
    setBusy(true);
    try {
      const s = startPlace || (await resolveFirst(startText));
      const d = destPlace || (await resolveFirst(destText));
      if (!s || !d) { setError('Pick a start and a destination from the suggestions.'); return; }
      onSearch?.(s, d);
    } catch (e) {
      setError('Search is unavailable right now. Try again in a moment.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ width: '100%', maxWidth: 760, backgroundColor: C.creamLight, borderRadius: 24, padding: wide ? 28 : 20,
      borderWidth: 1, borderColor: C.creamDeep,
      flexDirection: wide ? 'row' : 'column', gap: 20, alignItems: 'stretch', zIndex: 50, overflow: 'visible' }}>

      {/* LEFT: heading + inputs + search button */}
      <View style={{ flex: 1, gap: 16, overflow: 'visible' }}>
        <Text style={{ fontSize: 24, fontWeight: '800', color: C.ink }}>Get Me Somewhere</Text>

        <View style={{ flex: 1, gap: 12, justifyContent: 'space-between', overflow: 'visible' }}>
          {/* Inputs container with overlapping swap button */}
          <View style={{ position: 'relative', gap: 10, overflow: 'visible', zIndex: 20 }}>
            <Field icon={MapPin} color={C.green} placeholder="Start"
              value={startText} place={startPlace}
              onChange={(t) => { setStartText(t); setStartPlace(null); }}
              focused={focus === 's'} onFocus={() => setFocus('s')} onBlur={() => setFocus(null)} />
            
            {/* Start Suggestions Dropdown */}
            {focus === 's' && startResults.length > 0 && (
              <View style={{
                position: 'absolute',
                top: '48PCT' in {} ? 0 : '48%',
                left: 0,
                right: 0,
                maxHeight: 180,
                zIndex: 9999,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: C.creamDeep,
                backgroundColor: C.creamLight,
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: 0.2,
                shadowRadius: 8,
                elevation: 10,
              }}>
                <ScrollView nestedScrollEnabled={true} keyboardShouldPersistTaps="handled">
                  {startResults.map((r) => (
                    <Pressable key={r.id}
                      onPress={async () => {
                        setStartResults([]);
                        const p = await resolvePlace(r);
                        if (p) { setStartPlace(p); setStartText(p.name); }
                      }}
                      style={{ padding: 12, backgroundColor: C.creamLight, borderBottomWidth: 1, borderBottomColor: C.creamDeep }}>
                      <Text style={{ color: C.ink, fontWeight: '700' }}>{r.name}</Text>
                      <Text style={{ color: C.brown, fontSize: 12 }} numberOfLines={1}>{r.address}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            )}

            <Field icon={Navigation} color={C.red} placeholder="Destination"
              value={destText} place={destPlace}
              onChange={(t) => { setDestText(t); setDestPlace(null); }}
              focused={focus === 'd'} onFocus={() => setFocus('d')} onBlur={() => setFocus(null)} />

            {/* Destination Suggestions Dropdown */}
            {focus === 'd' && destResults.length > 0 && (
              <View style={{
                position: 'absolute',
                top: '100%',
                left: 0,
                right: 0,
                maxHeight: 180,
                zIndex: 9999,
                marginTop: 4,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: C.creamDeep,
                backgroundColor: C.creamLight,
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: 0.2,
                shadowRadius: 8,
                elevation: 10,
              }}>
                <ScrollView nestedScrollEnabled={true} keyboardShouldPersistTaps="handled">
                  {destResults.map((r) => (
                    <Pressable key={r.id}
                      onPress={async () => {
                        setDestResults([]);
                        const p = await resolvePlace(r);
                        if (p) { setDestPlace(p); setDestText(p.name); }
                      }}
                      style={{ padding: 12, backgroundColor: C.creamLight, borderBottomWidth: 1, borderBottomColor: C.creamDeep }}>
                      <Text style={{ color: C.ink, fontWeight: '700' }}>{r.name}</Text>
                      <Text style={{ color: C.brown, fontSize: 12 }} numberOfLines={1}>{r.address}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            )}

            {/* Swap Button straddling the right border line */}
            <Pressable onPress={swap} accessibilityLabel="Swap start and destination"
              style={{
                position: 'absolute',
                right: -14,
                top: '50%',
                marginTop: -18,
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: C.brown,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 2,
                borderColor: C.creamLight,
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.2,
                shadowRadius: 4,
                elevation: 5,
                zIndex: 30,
              }}>
              <ArrowUpDown size={16} color={C.cream} />
            </Pressable>
          </View>

          {error && <Text style={{ color: C.red, fontSize: 12, fontWeight: '700', marginTop: 8 }}>{error}</Text>}

          {/* Action Row */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'flex-end', marginTop: 12, zIndex: 1 }}>
            <Pressable onPress={handleBookmarkPress} accessibilityLabel="Bookmark this route"
              style={{
                width: 44, height: 44, borderRadius: 12,
                backgroundColor: isBookmarked ? C.red : C.cream,
                borderWidth: 1.5, borderColor: isBookmarked ? C.red : C.creamDeep,
                alignItems: 'center', justifyContent: 'center'
              }}>
              <Bookmark size={18} color={isBookmarked ? C.cream : C.brown} fill={isBookmarked ? C.cream : 'none'} />
            </Pressable>

            <Pressable onPress={submit} disabled={busy}
              style={{ flexDirection: 'row', alignItems: 'center',
                justifyContent: 'center', gap: 8, backgroundColor: C.red, opacity: busy ? 0.7 : 1,
                paddingHorizontal: 22, borderRadius: 12, height: 44 }}>
              <Search size={16} color={C.cream} />
              <Text style={{ color: C.cream, fontWeight: '800' }}>{busy ? 'Searching...' : 'Search Route'}</Text>
            </Pressable>
          </View>
        </View>
      </View>

      {/* Vertical Divider */}
      <View style={wide ? { width: 1, backgroundColor: C.creamDeep } : { height: 1, backgroundColor: C.creamDeep }} />

      {/* RIGHT: map option */}
      <Pressable onPress={onPickMap} style={{ width: wide ? 150 : '100%', alignSelf: 'stretch', alignItems: 'center',
        justifyContent: 'center', gap: 8, paddingVertical: 12, borderRadius: 16, backgroundColor: C.cream }}>
        <MapIcon size={48} color={C.green} strokeWidth={1.5} />
        <Text style={{ fontWeight: '800', color: C.ink }}>Choose from Map</Text>
      </Pressable>
    </View>
  );
}