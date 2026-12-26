import React, { useState } from 'react';
import { View, Text, TextInput, Pressable } from 'react-native';
import { User, Mail, Lock } from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { C } from '../theme';

export default function SettingsScreen() {
  const { user } = useAuth();
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [email, setEmail] = useState(user?.email || '');

  return (
    <View style={{ flex: 1, padding: 32, backgroundColor: C.creamLight, maxWidth: 800, alignSelf: 'center', width: '100%', gap: 24 }}>
      <Text style={{ fontSize: 28, fontWeight: '800', color: C.ink }}>Settings</Text>
      
      <View style={{ gap: 16 }}>
        <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink }}>User Profile</Text>
        <View style={{ height: 1, backgroundColor: C.creamDeep }} />

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 20, marginTop: 8 }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: C.creamDeep, alignItems: 'center', justifyContent: 'center' }}>
            <User size={32} color={C.brown} />
          </View>
          <View style={{ flex: 1, gap: 16 }}>
            <View style={{ gap: 6 }}>
              <Text style={{ fontSize: 11, fontWeight: '800', color: C.brown }}>FULL NAME</Text>
              <TextInput
                value={fullName}
                onChangeText={setFullName}
                style={{ backgroundColor: '#ffffff', borderWidth: 1, borderColor: C.creamDeep, borderRadius: 12, padding: 12, fontSize: 14, color: C.ink, fontWeight: '600', outlineStyle: 'none' }}
              />
            </View>

            <View style={{ gap: 6 }}>
              <Text style={{ fontSize: 11, fontWeight: '800', color: C.brown }}>EMAIL ADDRESS</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                style={{ backgroundColor: '#ffffff', borderWidth: 1, borderColor: C.creamDeep, borderRadius: 12, padding: 12, fontSize: 14, color: C.ink, fontWeight: '600', outlineStyle: 'none' }}
              />
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}