import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { mapHtml } from './mapHtml';
const KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_KEY;

const MapCanvas = forwardRef(({
  onMove, onPick, onTerminalPick, route, markers, terminals, focusTerminal, explore,
}, ref) => {
  const frame = useRef(null);
  const post = (msg) => frame.current?.contentWindow?.postMessage(JSON.stringify(msg), '*');

  useImperativeHandle(ref, () => ({
    flyTo: (lat, lng) => post({ type: 'fly', lat, lng }),
  }));

  useEffect(() => { post({ type: 'route', route }); }, [route]);
  useEffect(() => {
    if (markers) post({ type: 'markers', start: markers.start, dest: markers.dest });
  }, [markers]);
  useEffect(() => {
    post({ type: 'terminals', items: terminals || [], focus: focusTerminal ?? null });
  }, [terminals, focusTerminal]);
  useEffect(() => { post({ type: 'explore', data: explore || null }); }, [explore]);

  useEffect(() => {
    const h = (e) => {
      if (e.source !== frame.current?.contentWindow) return;
      try {
        const m = JSON.parse(e.data);
        if (m.type === 'move') onMove?.(m);
        else if (m.type === 'pick') onPick?.(m);
        else if (m.type === 'terminal') onTerminalPick?.(m);
      } catch (x) {}
    };
    window.addEventListener('message', h);
    return () => window.removeEventListener('message', h);
  }, [onMove, onPick, onTerminalPick]);

  return React.createElement('iframe', {
    ref: frame,
    srcDoc: mapHtml(KEY),
    onLoad: () => {
      post({ type: 'route', route });
      if (markers) post({ type: 'markers', start: markers.start, dest: markers.dest });
      post({ type: 'terminals', items: terminals || [], focus: focusTerminal ?? null });
      post({ type: 'explore', data: explore || null });
    },
    style: {
      border: 0,
      width: '100%',
      height: '100%',
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
    },
  });
});

export default MapCanvas;