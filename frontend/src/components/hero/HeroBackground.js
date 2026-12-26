import React from 'react';
import { View, Platform } from 'react-native';
import HeroVideo from './HeroVideo';

export default function HeroBackground() {
  if (Platform.OS !== 'web') return null; 

  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <HeroVideo />
      {/* Readability overlay: strong behind the text, lighter at the edges so pins show */}
      <View
        style={{
          position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'transparent',
          backgroundImage:
            'radial-gradient(ellipse at center, rgba(255,248,235,0.92) 0%, rgba(255,248,235,0.7) 45%, rgba(255,248,235,0.15) 100%)',
        }}
      />
    </View>
  );
}