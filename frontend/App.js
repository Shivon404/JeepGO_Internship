import React, { useState } from 'react';
import { StatusBar } from 'react-native';
import HomeScreen from './src/screens/HomeScreen';
import MapPickerScreen from './src/screens/MapPickerScreen';
import RouteResultsScreen from './src/screens/RouteResultsScreen';
import { AuthProvider } from './src/context/AuthContext';

export default function App() {
  const [screen, setScreen] = useState('home'); // 'home' | 'map' | 'results'
  const [preset, setPreset] = useState(null);
  const [searchParams, setSearchParams] = useState({ start: null, destination: null });

  const goToResults = (start, destination) => {
    setSearchParams({ start, destination });
    setPreset({ start, dest: destination });
    setScreen('results');
  };

  return (
    <AuthProvider>
      <StatusBar barStyle="dark-content" />
      {screen === 'map' ? (
        <MapPickerScreen
          onBack={() => setScreen('home')}
          onDone={(r) => goToResults(r.start, r.dest)}
        />
      ) : screen === 'results' ? (
        <RouteResultsScreen
          start={searchParams.start}
          dest={searchParams.destination}
          onHome={() => setScreen('home')}
        />
      ) : (
        <HomeScreen
          preset={preset}
          onChooseMap={() => setScreen('map')}
          onSearch={goToResults}
        />
      )}
    </AuthProvider>
  );
}