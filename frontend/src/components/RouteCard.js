import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, View, Text, Pressable } from 'react-native';
import { ChevronDown, Navigation, Footprints, Bus, MapPin } from 'lucide-react-native';
import { C } from '../theme';

const LEG_COLORS = ['#A31621', '#3B7A57', '#D69E2E', '#DD6B20'];

const TRAFFIC = {
  Light: { dot: '#2F855A', bg: 'rgba(47, 133, 90, 0.12)' },
  Moderate: { dot: '#D69E2E', bg: 'rgba(214, 158, 46, 0.16)' },
  Heavy: { dot: '#C53030', bg: 'rgba(197, 48, 48, 0.12)' },
};

// Parse step-by-step guidance string into formatted step objects
function parseSteps(guidanceStr) {
  if (!guidanceStr) return [];
  const parts = guidanceStr.split(/,\s*/);

  return parts.map((part) => {
    const text = part.trim().replace(/\.$/, '');
    const lower = text.toLowerCase();

    if (lower.includes('walk') && lower.includes('destination')) {
      return { text, icon: MapPin, color: C.red };
    }
    if (lower.includes('walk')) {
      return { text, icon: Footprints, color: C.brown };
    }
    if (lower.includes('board') || lower.includes('ride')) {
      return { text, icon: Bus, color: '#1A73E8' };
    }
    return { text, icon: Navigation, color: C.ink };
  });
}

export default function RouteCard({ route, active, onPress }) {
  const [expanded, setExpanded] = useState(false);
  const [contentHeight, setContentHeight] = useState(0);
  const progress = useRef(new Animated.Value(0)).current; // 0 = closed, 1 = open

  const legCodes = route.legs && route.legs.length
    ? route.legs.map((l) => l.route_id || l.code)
    : (route.code ? route.code.split(' + ') : []);

  const transferCount = route.transfers !== undefined
    ? route.transfers
    : Math.max(0, legCodes.length - 1);

  const steps = parseSteps(route.notes || route.guidance);

  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: expanded ? 1 : 0,
      duration: expanded ? 280 : 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false, // height cannot use the native driver
    });
    animation.start();
    return () => animation.stop();
  }, [expanded, progress]);

  const toggleDropdown = (e) => {
    // Prevent parent card onPress from firing when clicking the dropdown button specifically
    if (e && e.stopPropagation) e.stopPropagation();
    setExpanded((prev) => !prev);
  };

  const panelHeight = progress.interpolate({ inputRange: [0, 1], outputRange: [0, contentHeight] });
  const panelOpacity = progress.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 0, 1] });
  const panelShift = progress.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] });
  const chevronTurn = progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });

  return (
    <Pressable
      onPress={onPress}
      accessibilityState={{ selected: active }}
      style={{
        borderRadius: 14,
        padding: 16,
        borderWidth: 2,
        borderColor: active ? C.red : C.creamDeep,
        backgroundColor: active ? 'rgba(163,22,33,0.04)' : C.cream,
      }}
    >
      <View style={{ gap: 10 }}>
        {/* Top Header Row: Badges & Travel Duration */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            {legCodes.map((code, index) => {
              const badgeColor = LEG_COLORS[index % LEG_COLORS.length];
              return (
                <React.Fragment key={index}>
                  {index > 0 && (
                    <Text style={{ fontSize: 13, color: C.brown, fontWeight: '700' }}>→</Text>
                  )}
                  <View style={{
                    backgroundColor: badgeColor,
                    borderRadius: 8,
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                  }}>
                    <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 13 }}>{code}</Text>
                  </View>
                </React.Fragment>
              );
            })}
          </View>

          <Text style={{ color: C.ink, fontWeight: '800', fontSize: 16 }}>{route.time}</Text>
        </View>

        {/* Subtitle Details + Manual Dropdown Button */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ color: C.brown, fontSize: 13, fontWeight: '500' }}>
            {transferCount === 0 ? 'Direct' : `${transferCount} transfer${transferCount > 1 ? 's' : ''}`} · {route.km} km · {route.walk} min walk
          </Text>

          {steps.length > 0 && (
            <Pressable
              onPress={toggleDropdown}
              hitSlop={8}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderRadius: 6,
                backgroundColor: expanded ? C.creamDeep : 'transparent',
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: '700', color: C.brown }}>
                {expanded ? 'Hide steps' : 'View steps'}
              </Text>
              <Animated.View style={{ transform: [{ rotate: chevronTurn }] }}>
                <ChevronDown size={16} color={C.brown} />
              </Animated.View>
            </Pressable>
          )}
        </View>


                {/* Live traffic + ETA: shown once Google answers for the selected trip */}
        {(route.traffic || route.trafficLoading) && (
          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            {route.traffic ? (
              <>
                <View style={{
                  flexDirection: 'row', alignItems: 'center', gap: 6,
                  paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99,
                  backgroundColor: TRAFFIC[route.traffic.level].bg,
                }}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: TRAFFIC[route.traffic.level].dot }} />
                  <Text style={{ fontSize: 12, fontWeight: '800', color: C.ink }}>{route.traffic.level} traffic</Text>
                </View>
                <Text style={{ fontSize: 12, fontWeight: '600', color: C.brown }}>
                  {route.traffic.extraMin > 0
                    ? `+${route.traffic.extraMin} min from traffic`
                    : route.traffic.extraMin < 0
                      ? `${-route.traffic.extraMin} min faster than usual`
                      : 'Normal speed'}
                  {' · '}Arrive ~{route.traffic.arrive.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                </Text>
              </>
            ) : (
              <Text style={{ fontSize: 12, fontWeight: '600', color: C.brown }}>Checking live traffic...</Text>
            )}
          </View>
        )}
      </View>

      {/* Step-by-Step Directions: height, fade and slide are animated */}
      {steps.length > 0 && (
        <Animated.View style={{ height: panelHeight, overflow: 'hidden' }}>
          {/* Absolute so its real height can be measured while the panel is collapsed */}
          <Animated.View
            onLayout={(e) => {
              const h = Math.ceil(e.nativeEvent.layout.height);
              if (h !== contentHeight) setContentHeight(h);
            }}
            style={{ position: 'absolute', left: 0, right: 0, top: 0, opacity: panelOpacity, transform: [{ translateY: panelShift }] }}
          >
            <View style={{ paddingTop: 10 }}>
              <View style={{
                paddingTop: 12,
                borderTopWidth: 1,
                borderTopColor: 'rgba(140, 106, 74, 0.2)',
                gap: 10,
              }}>
                <Text style={{ fontSize: 11, fontWeight: '800', color: C.brown, letterSpacing: 0.6 }}>
                  STEP-BY-STEP DIRECTIONS
                </Text>

                {steps.map((step, idx) => {
                  const IconComponent = step.icon;
                  return (
                    <View key={idx} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                      <View style={{
                        width: 26,
                        height: 26,
                        borderRadius: 13,
                        backgroundColor: C.creamLight,
                        borderWidth: 1,
                        borderColor: C.creamDeep,
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginTop: 1,
                      }}>
                        <IconComponent size={14} color={step.color} />
                      </View>

                      <Text style={{ flex: 1, color: C.ink, fontSize: 13, lineHeight: 19, fontWeight: '600' }}>
                        {step.text}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </View>
          </Animated.View>
        </Animated.View>
      )}
    </Pressable>
  );
}