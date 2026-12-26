import React, { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { Calculator, User, GraduationCap, Accessibility, ChevronDown, ChevronUp } from 'lucide-react-native';
import { C } from '../theme';

const TYPES = [
  { key: 'regular', label: 'Regular', icon: User },
  { key: 'student', label: 'Student', icon: GraduationCap },
  { key: 'senior', label: 'Senior/PWD', icon: Accessibility },
];

export default function FareCalculator({ type, onChange, fare }) {
  const [expanded, setExpanded] = useState(false);

  const activeTypeObj = TYPES.find(t => t.key === type) || TYPES[0];

  return (
    <View style={{ backgroundColor: 'transparent' }}>
      {/* Collapsed Header / Summary Bar */}
      <Pressable
        onPress={() => setExpanded(prev => !prev)}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 12,
          paddingVertical: 8,
          backgroundColor: 'transparent',
        })}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }}>
            <Calculator size={14} color={C.brown} />
          </View>
          <View>
            <Text style={{ fontSize: 12, fontWeight: '600', color: C.ink }}>Fare Estimator</Text>
            <Text style={{ fontSize: 10, fontWeight: '600', color: C.brown }}>
              {activeTypeObj.label} {type !== 'regular' && '(20% off)'}
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ fontSize: 15, fontWeight: '400', color: C.ink }}>₱{fare.toFixed(2)}</Text>
          {expanded ? <ChevronUp size={16} color={C.brown} /> : <ChevronDown size={16} color={C.brown} />}
        </View>
      </Pressable>

      {/* Expanded Accordion Body */}
      {expanded && (
        <View style={{ paddingHorizontal: 12, paddingVertical: 4, gap: 10, backgroundColor: 'transparent' }}>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {TYPES.map(({ key, label, icon: Icon }) => {
              const on = type === key;
              return (
                <Pressable 
                  key={key} 
                  onPress={() => {
                    onChange(key);
                    setExpanded(false);
                  }} 
                  accessibilityState={{ selected: on }}
                  style={{ 
                    flex: 1, 
                    paddingVertical: 8, 
                    borderRadius: 10, 
                    alignItems: 'center', 
                    gap: 4,
                    backgroundColor: 'transparent', 
                    borderWidth: 0,
                    borderColor: 'transparent'
                  }}
                >
                  <Icon size={14} color={on ? C.red : C.brown} />
                  <Text style={{ fontSize: 9, fontWeight: '600', letterSpacing: 0.5, color: on ? C.red : C.brown }}>
                    {label.toUpperCase()}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
    </View>
  );
}