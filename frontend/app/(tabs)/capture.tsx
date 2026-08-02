import { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  TextInput,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { api } from "@/src/api";
import { getCurrentLocation, openAppSettings } from "@/src/location";
import { theme } from "@/src/theme";

type Privacy = "public_nearby" | "friends_only" | "just_me";
type Duration = 1 | 4 | 12 | 24;

const PRIVACY_OPTIONS: { key: Privacy; label: string; icon: keyof typeof Ionicons.glyphMap; desc: string }[] = [
  { key: "public_nearby", label: "Public nearby", icon: "earth", desc: "Anyone within your radius" },
  { key: "friends_only", label: "Friends only", icon: "people", desc: "Only people you've added" },
  { key: "just_me", label: "Just me", icon: "lock-closed", desc: "Private — only you" },
];

const DURATIONS: Duration[] = [1, 4, 12, 24];

export default function CaptureScreen() {
  const [image, setImage] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [privacy, setPrivacy] = useState<Privacy>("public_nearby");
  const [duration, setDuration] = useState<Duration>(4);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  const pickFromCamera = async () => {
    setError("");
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      if (!perm.canAskAgain) openAppSettings();
      setError("Camera permission is required");
      return;
    }
    const res = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.6,
      base64: true,
    });
    if (!res.canceled && res.assets[0]?.base64) {
      setImage(res.assets[0].base64);
    }
  };

  const pickFromLibrary = async () => {
    setError("");
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      if (!perm.canAskAgain) openAppSettings();
      setError("Photo library permission is required");
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.6,
      base64: true,
    });
    if (!res.canceled && res.assets[0]?.base64) {
      setImage(res.assets[0].base64);
    }
  };

  const post = async () => {
    if (!image) return;
    setError("");
    setPosting(true);
    const loc = await getCurrentLocation();
    if (!loc.ok) {
      setError("We need your location to post");
      setPosting(false);
      return;
    }
    try {
      await api.createPost({
        image_base64: image,
        caption: caption.trim(),
        lat: loc.lat,
        lon: loc.lon,
        privacy,
        duration_hours: duration,
      });
      // Reset & go to feed
      setImage(null);
      setCaption("");
      setPrivacy("public_nearby");
      setDuration(4);
      router.replace("/(tabs)");
    } catch (e: any) {
      setError(e?.message || "Failed to post");
    } finally {
      setPosting(false);
    }
  };

  if (!image) {
    return (
      <SafeAreaView style={styles.container} edges={["top"]}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Post a photo</Text>
          <Text style={styles.headerSub}>
            Choose how it&apos;s shared before sending.
          </Text>
        </View>
        <View style={styles.picker}>
          <TouchableOpacity
            style={styles.pickBox}
            onPress={pickFromCamera}
            testID="capture-camera-btn"
            activeOpacity={0.85}
          >
            <View style={styles.pickIconWrap}>
              <Ionicons name="camera" size={32} color={theme.colors.brand} />
            </View>
            <Text style={styles.pickTitle}>Take photo</Text>
            <Text style={styles.pickSub}>Use your camera</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.pickBox}
            onPress={pickFromLibrary}
            testID="capture-library-btn"
            activeOpacity={0.85}
          >
            <View style={styles.pickIconWrap}>
              <Ionicons name="images" size={32} color={theme.colors.brand} />
            </View>
            <Text style={styles.pickTitle}>Choose from library</Text>
            <Text style={styles.pickSub}>Pick an existing photo</Text>
          </TouchableOpacity>
        </View>
        {!!error && (
          <Text style={[styles.error, { paddingHorizontal: theme.spacing.xl }]}>
            {error}
          </Text>
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <KeyboardAwareScrollView
        contentContainerStyle={{ paddingBottom: theme.spacing.xl }}
        bottomOffset={20}
      >
        <View style={styles.previewWrap}>
          <Image
            source={{ uri: `data:image/jpeg;base64,${image}` }}
            style={styles.preview}
          />
          <TouchableOpacity
            style={styles.previewClose}
            onPress={() => setImage(null)}
            testID="capture-clear-btn"
          >
            <Ionicons name="close" size={20} color={theme.colors.onSurfaceInverse} />
          </TouchableOpacity>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Caption (optional)</Text>
          <TextInput
            value={caption}
            onChangeText={setCaption}
            placeholder="Say something about this moment"
            placeholderTextColor={theme.colors.muted}
            style={styles.captionInput}
            multiline
            maxLength={280}
            testID="capture-caption-input"
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Who can see this?</Text>
          {PRIVACY_OPTIONS.map((p) => (
            <TouchableOpacity
              key={p.key}
              onPress={() => setPrivacy(p.key)}
              style={[
                styles.privacyRow,
                privacy === p.key && styles.privacyRowActive,
              ]}
              testID={`privacy-${p.key}`}
              activeOpacity={0.85}
            >
              <View
                style={[
                  styles.privacyIconWrap,
                  privacy === p.key && { backgroundColor: theme.colors.brand },
                ]}
              >
                <Ionicons
                  name={p.icon}
                  size={18}
                  color={
                    privacy === p.key
                      ? theme.colors.onBrandPrimary
                      : theme.colors.onSurfaceTertiary
                  }
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.privacyLabel,
                    privacy === p.key && { color: theme.colors.onBrandTertiary },
                  ]}
                >
                  {p.label}
                </Text>
                <Text style={styles.privacyDesc}>{p.desc}</Text>
              </View>
              {privacy === p.key && (
                <Ionicons
                  name="checkmark-circle"
                  size={22}
                  color={theme.colors.brand}
                />
              )}
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Auto-delete after</Text>
          <View style={styles.durations}>
            {DURATIONS.map((d) => (
              <TouchableOpacity
                key={d}
                onPress={() => setDuration(d)}
                style={[
                  styles.durationChip,
                  duration === d && styles.durationChipActive,
                ]}
                testID={`duration-${d}h`}
              >
                <Text
                  style={[
                    styles.durationText,
                    duration === d && styles.durationTextActive,
                  ]}
                >
                  {d}h
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {!!error && (
          <Text style={[styles.error, { paddingHorizontal: theme.spacing.xl }]} testID="capture-error">
            {error}
          </Text>
        )}

        <View style={{ paddingHorizontal: theme.spacing.xl, marginTop: theme.spacing.lg }}>
          <TouchableOpacity
            style={[styles.shareBtn, posting && { opacity: 0.6 }]}
            onPress={post}
            disabled={posting}
            testID="capture-share-btn"
            activeOpacity={0.85}
          >
            {posting ? (
              <ActivityIndicator color={theme.colors.onBrandPrimary} />
            ) : (
              <>
                <Ionicons name="send" size={18} color={theme.colors.onBrandPrimary} />
                <Text style={styles.shareText}>Share</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.surface },
  header: {
    paddingHorizontal: theme.spacing.xl,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing.xl,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: "700",
    color: theme.colors.onSurface,
    letterSpacing: -0.5,
  },
  headerSub: {
    color: theme.colors.onSurfaceTertiary,
    marginTop: 4,
    fontSize: theme.font.base,
  },
  picker: {
    flex: 1,
    paddingHorizontal: theme.spacing.xl,
    gap: theme.spacing.lg,
  },
  pickBox: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    padding: theme.spacing.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: "flex-start",
    gap: theme.spacing.sm,
  },
  pickIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.colors.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: theme.spacing.sm,
  },
  pickTitle: {
    fontSize: theme.font.lg,
    fontWeight: "700",
    color: theme.colors.onSurface,
  },
  pickSub: {
    fontSize: theme.font.base,
    color: theme.colors.onSurfaceTertiary,
  },
  previewWrap: {
    margin: theme.spacing.xl,
    borderRadius: theme.radius.lg,
    overflow: "hidden",
    position: "relative",
    backgroundColor: "#000",
  },
  preview: { width: "100%", aspectRatio: 4 / 5 },
  previewClose: {
    position: "absolute",
    top: theme.spacing.md,
    right: theme.spacing.md,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(28,28,30,0.7)",
    alignItems: "center",
    justifyContent: "center",
  },
  section: {
    paddingHorizontal: theme.spacing.xl,
    marginTop: theme.spacing.md,
  },
  sectionLabel: {
    fontSize: theme.font.base,
    fontWeight: "600",
    color: theme.colors.onSurfaceTertiary,
    marginBottom: theme.spacing.md,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  captionInput: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    fontSize: theme.font.lg,
    color: theme.colors.onSurface,
    minHeight: 80,
    textAlignVertical: "top",
  },
  privacyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.md,
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: theme.spacing.sm,
  },
  privacyRowActive: {
    borderColor: theme.colors.brand,
    backgroundColor: theme.colors.brandTertiary,
  },
  privacyIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.surfaceTertiary,
    alignItems: "center",
    justifyContent: "center",
  },
  privacyLabel: {
    fontSize: theme.font.lg,
    fontWeight: "600",
    color: theme.colors.onSurface,
  },
  privacyDesc: {
    fontSize: theme.font.sm,
    color: theme.colors.onSurfaceTertiary,
    marginTop: 2,
  },
  durations: {
    flexDirection: "row",
    gap: theme.spacing.sm,
  },
  durationChip: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: "center",
  },
  durationChipActive: {
    backgroundColor: theme.colors.brandTertiary,
    borderColor: theme.colors.brand,
  },
  durationText: {
    fontSize: theme.font.lg,
    fontWeight: "600",
    color: theme.colors.onSurfaceTertiary,
  },
  durationTextActive: { color: theme.colors.onBrandTertiary },
  shareBtn: {
    height: 54,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.brand,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: theme.spacing.sm,
  },
  shareText: {
    color: theme.colors.onBrandPrimary,
    fontSize: theme.font.lg,
    fontWeight: "700",
  },
  error: {
    color: theme.colors.error,
    fontSize: theme.font.base,
    marginTop: theme.spacing.md,
  },
});
