import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, ActivityIndicator } from 'react-native';
import { Bookmark, Trash2 } from 'lucide-react-native';
import { listBookmarks, deleteBookmark } from '../services/auth';
import { C } from '../theme';

export default function BookmarkSidebar({ onSelectBookmark }) {
  const [bookmarks, setBookmarks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [hoveredId, setHoveredId] = useState(null);

  const loadBookmarks = async () => {
    try {
      setLoading(true);
      const data = await listBookmarks();
      setBookmarks(data || []);
    } catch (e) {
      setError('Could not load your saved trips.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBookmarks();
  }, []);

  const handleDelete = async (id, e) => {
    e?.stopPropagation();
    try {
      await deleteBookmark(id);
      setBookmarks((prev) => prev.filter((b) => b.id !== id));
    } catch (err) {
      // handle error if needed
    }
  };

  return (
    <View style={{ flex: 1, padding: 16, gap: 12, backgroundColor: C.creamLight, maxWidth: 800, alignSelf: 'center', width: '100%' }}>
      {/* Title font matching Route Exploration / Settings */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ fontSize: 18, fontWeight: '800', color: C.ink }}>Saved Bookmarks</Text>
        
      </View>
      <View style={{ height: 1, backgroundColor: C.creamDeep }} />

      {loading ? (
        <View style={{ paddingVertical: 40, alignItems: 'center' }}>
          <ActivityIndicator color={C.red} size="large" />
        </View>
      ) : error ? (
        <Text style={{ color: C.red, fontWeight: '700' }}>{error}</Text>
      ) : bookmarks.length === 0 ? (
        <View style={{ paddingVertical: 40, alignItems: 'center', gap: 8 }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: C.ink }}>No saved routes yet</Text>
          <Text style={{ fontSize: 13, color: C.brown, textAlign: 'center', maxWidth: 360 }}>
            Search for a route on your dashboard or results screen and tap "Save this trip" to store it here for quick one-tap access.
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ gap: 12 }} showsVerticalScrollIndicator={false}>
          {bookmarks.map((bm) => {
            const isHovered = hoveredId === bm.id;
            return (
              <Pressable
                key={bm.id}
                onPress={() => {
                  if (onSelectBookmark && bm.start && bm.dest) {
                    onSelectBookmark(bm.start, bm.dest);
                  }
                }}
                onHoverIn={() => setHoveredId(bm.id)}
                onHoverOut={() => setHoveredId(null)}
                style={{
                  backgroundColor: isHovered ? 'rgba(163, 22, 33, 0.04)' : '#FFFFFF',
                  borderRadius: 16,
                  padding: 20,
                  borderWidth: 2,
                  borderColor: isHovered ? C.red : C.creamDeep,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  boxShadow: isHovered ? '0 6px 16px rgba(163, 22, 33, 0.12)' : '0 4px 12px rgba(0,0,0,0.04)',
                }}
              >
                {/* Clean label without duplicate text */}
                <View style={{ flex: 1, paddingRight: 12 }}>
                  <Text style={{ fontSize: 17, fontWeight: '800', color: C.ink, lineHeight: 24 }}>
                    {bm.label || `${bm.start?.name} → ${bm.dest?.name}`}
                  </Text>
                </View>

                {/* Delete button */}
                <Pressable
                  onPress={(e) => handleDelete(bm.id, e)}
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 10,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: isHovered ? 'rgba(197, 48, 48, 0.1)' : 'transparent',
                  }}
                  accessibilityLabel="Delete bookmark"
                >
                  <Trash2 size={18} color={isHovered ? C.red : C.brown} />
                </Pressable>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}