// MOBILE version (WebView). Needs: npx expo install react-native-webview
import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import { WebView } from 'react-native-webview';
import { mapHtml } from './mapHtml';

const MapCanvas = forwardRef(({ onMove }, ref) => {
  const web = useRef(null);
  useImperativeHandle(ref, () => ({
    flyTo: (lat, lng) => web.current?.injectJavaScript(`fly(${lat},${lng});true;`),
  }));
  return (
    <WebView ref={web} originWhitelist={['*']} source={{ html: mapHtml() }} style={{ flex: 1 }}
      onMessage={(e) => { try { const m = JSON.parse(e.nativeEvent.data); if (m.type === 'move') onMove?.(m); } catch (x) {} }} />
  );
});
export default MapCanvas;