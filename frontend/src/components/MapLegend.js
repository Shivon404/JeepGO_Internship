import React, { useState, useRef } from 'react';
import { View, Text, Pressable, Animated } from 'react-native';
import { Layers, ChevronDown } from 'lucide-react-native';
import { C } from '../theme';

export default function MapLegend() {
  const [collapsed, setCollapsed] = useState(false);
  const animController = useRef(new Animated.Value(1)).current;

  const toggleCollapse = () => {
    const toValue = collapsed ? 1 : 0;
    setCollapsed(!collapsed);
    Animated.timing(animController, {
      toValue,
      duration: 220,
      useNativeDriver: false,
    }).start();
  };

  // Height interpolated precisely for 3 items (Jeepney Route, Walking Path, Traffic)
  const heightAnim = animController.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 108],
  });

  const opacityAnim = animController.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 1],
  });

  const chevronRotation = animController.interpolate({
    inputRange: [0, 1],
    outputRange: ['180deg', '0deg'],
  });

  return (
    <View style={{
      position: 'absolute',
      bottom: 24,
      left: 16,
      backgroundColor: C.creamLight,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: C.creamDeep,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.12,
      shadowRadius: 6,
      elevation: 4,
      overflow: 'hidden',
      width: 200,
      zIndex: 20,
    }}>
      {/* Header / Toggle */}
      <Pressable
        onPress={toggleCollapse}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 14,
          paddingVertical: 12,
          backgroundColor: C.cream,
          borderBottomWidth: collapsed ? 0 : 1,
          borderBottomColor: C.creamDeep,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Layers size={18} color={C.brown} />
          <Text style={{ fontSize: 14, fontWeight: '800', color: C.ink }}>Map Legend</Text>
        </View>
        <Animated.View style={{ transform: [{ rotate: chevronRotation }] }}>
          <ChevronDown size={18} color={C.brown} />
        </Animated.View>
      </Pressable>

      {/* Animated Content */}
      <Animated.View style={{ height: heightAnim, opacity: opacityAnim, overflow: 'hidden' }}>
        <View style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 12 }}>
          {/* Active Jeepney Route */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 20, height: 4, backgroundColor: '#3B7A57', borderRadius: 2 }} />
            <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink }}>Jeepney Route</Text>
          </View>

          {/* Walking Path */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 20, height: 2, borderWidth: 1, borderColor: '#1A73E8', borderStyle: 'dashed' }} />
            <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink }}>Walking Path</Text>
          </View>

          {/* Traffic Congestion */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 20, height: 4, backgroundColor: C.red, borderRadius: 2 }} />
            <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink }}>Traffic / Congestion</Text>
          </View>
        </View>
      </Animated.View>
    </View>
  );
}