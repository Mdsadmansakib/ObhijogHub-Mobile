import * as Device from 'expo-device';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import type { CameraDetails } from '@/api/types';
import type { PickedFile } from '@/api/upload';

const LOCATION_TIMEOUT_MS = 10000;

type Place = Pick<CameraDetails, 'latitude' | 'longitude' | 'accuracy_metres' | 'location'>;
const noPlace = (location: Place['location']): Place => ({
  latitude: null,
  longitude: null,
  accuracy_metres: null,
  location,
});

async function readPlace(): Promise<Place> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const found = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), LOCATION_TIMEOUT_MS);
      }),
    ]);
    if (!found) return noPlace('unavailable');
    const { latitude, longitude, accuracy } = found.coords;
    return { latitude, longitude, accuracy_metres: accuracy, location: 'recorded' };
  } catch {
    return noPlace('unavailable');
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Takes a picture and records when, on which phone and, only if asked, where. Returns 'denied'
 * without camera permission and null when the person cancels.
 */
export async function takeVerifiedPhoto(
  withLocation: boolean,
): Promise<{ file: PickedFile; camera: CameraDetails } | 'denied' | null> {
  if (!(await ImagePicker.requestCameraPermissionsAsync()).granted) return 'denied';
  const mayLocate = withLocation && (await Location.requestForegroundPermissionsAsync()).granted;
  const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.9 });
  const capturedAt = new Date().toISOString();
  const asset = result.assets?.[0];
  if (!asset) return null;
  const place = mayLocate ? await readPlace() : noPlace(withLocation ? 'not_allowed' : 'off');
  return {
    file: { uri: asset.uri, name: 'camera.jpg', type: asset.mimeType || 'image/jpeg' },
    camera: {
      captured_at: capturedAt,
      ...place,
      device: [Device.manufacturer, Device.modelName].filter(Boolean).join(' ') || 'unknown',
      system: [Device.osName, Device.osVersion].filter(Boolean).join(' ') || 'unknown',
    },
  };
}
