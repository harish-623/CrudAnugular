import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';

// Called only by the explicit SOS action, never on startup or in the background.
if (Capacitor.isNativePlatform()) {
  Object.defineProperty(window, 'vyroDeviceLocation', {
    configurable: false,
    value: async (): Promise<{ latitude: number; longitude: number }> => {
      let permission = await Geolocation.checkPermissions();
      if (permission.location !== 'granted' && permission.coarseLocation !== 'granted') {
        permission = await Geolocation.requestPermissions({ permissions: ['location'] });
      }
      if (permission.location !== 'granted' && permission.coarseLocation !== 'granted') {
        throw new Error('Location permission not granted');
      }
      const point = await Geolocation.getCurrentPosition({
        enableHighAccuracy: permission.location === 'granted',
        timeout: 15000,
        maximumAge: 0
      });
      return { latitude: point.coords.latitude, longitude: point.coords.longitude };
    }
  });
}
