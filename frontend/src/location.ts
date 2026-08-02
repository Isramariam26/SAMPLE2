import * as Location from "expo-location";
import { Linking, Platform } from "react-native";

export type LocationResult =
  | { ok: true; lat: number; lon: number; mocked?: boolean }
  | { ok: false; reason: "denied" | "blocked" | "unavailable"; canAskAgain: boolean };

export async function getCurrentLocation(): Promise<LocationResult> {
  try {
    let perm = await Location.getForegroundPermissionsAsync();
    if (perm.status !== "granted") {
      if (!perm.canAskAgain) {
        return { ok: false, reason: "blocked", canAskAgain: false };
      }
      perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") {
        return {
          ok: false,
          reason: perm.canAskAgain ? "denied" : "blocked",
          canAskAgain: perm.canAskAgain,
        };
      }
    }
    const loc = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    return { ok: true, lat: loc.coords.latitude, lon: loc.coords.longitude };
  } catch (e) {
    // Web fallback
    if (Platform.OS === "web" && typeof navigator !== "undefined" && (navigator as any).geolocation) {
      return new Promise((resolve) => {
        (navigator as any).geolocation.getCurrentPosition(
          (pos: any) =>
            resolve({ ok: true, lat: pos.coords.latitude, lon: pos.coords.longitude }),
          () => resolve({ ok: false, reason: "denied", canAskAgain: true })
        );
      });
    }
    return { ok: false, reason: "unavailable", canAskAgain: true };
  }
}

export function openAppSettings() {
  Linking.openSettings();
}
