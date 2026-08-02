import { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Image,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Linking,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { api, Post, Featured } from "@/src/api";
import { getCurrentLocation, openAppSettings } from "@/src/location";
import { theme } from "@/src/theme";
import { storage } from "@/src/utils/storage";

const RADIUS_KEY = "nearby.radius_m";
const RADIUS_OPTIONS = [200, 500, 1000, 2000, 5000];

function privacyLabel(p: string) {
  if (p === "public_nearby") return "Public nearby";
  if (p === "friends_only") return "Friends only";
  return "Just me";
}

function privacyIcon(p: string): keyof typeof Ionicons.glyphMap {
  if (p === "public_nearby") return "earth";
  if (p === "friends_only") return "people";
  return "lock-closed";
}

function timeLeft(expiresAt: string): string {
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (ms <= 0) return "expired";
  const min = Math.floor(ms / 60000);
  if (min < 60) return `${min}m left`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m > 0 ? `${h}h ${m}m left` : `${h}h left`;
}

function distanceLabel(m: number, isMine: boolean): string {
  if (isMine) return "Your post";
  if (m < 50) return "Right here";
  if (m < 1000) return `${Math.round(m)}m away`;
  return `${(m / 1000).toFixed(1)}km away`;
}

export default function FeedScreen() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [featured, setFeatured] = useState<Featured | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>("");
  const [needsLocation, setNeedsLocation] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [radius, setRadius] = useState<number>(500);
  const [showRadius, setShowRadius] = useState(false);
  const insets = useSafeAreaInsets();
  const router = useRouter();

  useEffect(() => {
    (async () => {
      const stored = await storage.getItem<number>(RADIUS_KEY, 500);
      if (stored) setRadius(stored);
    })();
  }, []);

  const load = useCallback(
    async (radiusOverride?: number) => {
      setError("");
      setLoading(true);
      const loc = await getCurrentLocation();
      if (!loc.ok) {
        setNeedsLocation(true);
        setBlocked(loc.reason === "blocked");
        setLoading(false);
        return;
      }
      setNeedsLocation(false);
      try {
        const [data, feat] = await Promise.all([
          api.nearby(loc.lat, loc.lon, radiusOverride ?? radius),
          api.featured().catch(() => null),
        ]);
        setPosts(data);
        setFeatured(feat);
      } catch (e: any) {
        setError(e?.message || "Could not load feed");
      } finally {
        setLoading(false);
      }
    },
    [radius]
  );

  useEffect(() => {
    load();
  }, [load]);

  const setAndSaveRadius = async (r: number) => {
    setRadius(r);
    await storage.setItem(RADIUS_KEY, r);
    setShowRadius(false);
    load(r);
  };

  const renderPost = ({ item }: { item: Post }) => (
    <View style={styles.card} testID={`post-card-${item.id}`}>
      <Image
        source={{ uri: `data:image/jpeg;base64,${item.image_base64}` }}
        style={styles.postImage}
      />
      <LinearGradient
        colors={["transparent", "rgba(28,28,30,0.85)"]}
        locations={[0.4, 1]}
        style={styles.postScrim}
      />
      <View style={styles.expireChip}>
        <Ionicons name="time-outline" size={12} color={theme.colors.onBrandTertiary} />
        <Text style={styles.expireText}>{timeLeft(item.expires_at)}</Text>
      </View>
      <View style={styles.privacyChip}>
        <Ionicons
          name={privacyIcon(item.privacy)}
          size={12}
          color={theme.colors.onSurfaceInverse}
        />
        <Text style={styles.privacyChipText}>{privacyLabel(item.privacy)}</Text>
      </View>
      <View style={styles.postInfo}>
        <View style={styles.postAuthorRow}>
          <View style={styles.avatarCircle}>
            {item.avatar_base64 ? (
              <Image
                source={{ uri: `data:image/jpeg;base64,${item.avatar_base64}` }}
                style={styles.avatarImg}
              />
            ) : (
              <Text style={styles.avatarInitial}>
                {item.display_name?.[0]?.toUpperCase() || "?"}
              </Text>
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.author} numberOfLines={1}>
              {item.display_name}
            </Text>
            <Text style={styles.meta}>
              {distanceLabel(item.distance_m, item.is_mine)}
            </Text>
          </View>
        </View>
        {!!item.caption && (
          <Text style={styles.caption} numberOfLines={3}>
            {item.caption}
          </Text>
        )}
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Nearby</Text>
          <TouchableOpacity
            onPress={() => setShowRadius((v) => !v)}
            testID="feed-radius-btn"
            style={styles.radiusBtn}
          >
            <Ionicons name="options-outline" size={14} color={theme.colors.onSurfaceTertiary} />
            <Text style={styles.radiusText}>
              {radius < 1000 ? `${radius}m` : `${radius / 1000}km`} radius
            </Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity
          onPress={() => load()}
          testID="feed-refresh-btn"
          style={styles.refreshPill}
          activeOpacity={0.85}
        >
          {loading ? (
            <ActivityIndicator size="small" color={theme.colors.onBrandPrimary} />
          ) : (
            <>
              <Ionicons name="refresh" size={16} color={theme.colors.onBrandPrimary} />
              <Text style={styles.refreshText}>Refresh</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {showRadius && (
        <View style={styles.radiusPanel} testID="feed-radius-panel">
          {RADIUS_OPTIONS.map((r) => (
            <TouchableOpacity
              key={r}
              onPress={() => setAndSaveRadius(r)}
              style={[
                styles.radiusChip,
                radius === r && styles.radiusChipActive,
              ]}
              testID={`radius-option-${r}`}
            >
              <Text
                style={[
                  styles.radiusChipText,
                  radius === r && styles.radiusChipTextActive,
                ]}
              >
                {r < 1000 ? `${r}m` : `${r / 1000}km`}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {needsLocation ? (
        <View style={styles.empty} testID="feed-location-blocked">
          <Ionicons
            name="location-outline"
            size={48}
            color={theme.colors.onSurfaceTertiary}
          />
          <Text style={styles.emptyTitle}>Location required</Text>
          <Text style={styles.emptyText}>
            We need your location to show you photos posted nearby.
          </Text>
          <TouchableOpacity
            style={styles.emptyBtn}
            onPress={() => (blocked ? openAppSettings() : load())}
            testID="feed-location-cta"
          >
            <Text style={styles.emptyBtnText}>
              {blocked ? "Open Settings" : "Enable location"}
            </Text>
          </TouchableOpacity>
        </View>
      ) : error ? (
        <View style={styles.empty}>
          <Ionicons name="cloud-offline-outline" size={48} color={theme.colors.error} />
          <Text style={styles.emptyTitle}>Something went wrong</Text>
          <Text style={styles.emptyText}>{error}</Text>
          <TouchableOpacity style={styles.emptyBtn} onPress={() => load()}>
            <Text style={styles.emptyBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={posts}
          keyExtractor={(p) => p.id}
          renderItem={renderPost}
          contentContainerStyle={{
            padding: theme.spacing.lg,
            paddingBottom: insets.bottom + 100,
          }}
          ItemSeparatorComponent={() => <View style={{ height: theme.spacing.lg }} />}
          ListHeaderComponent={
            featured ? (
              <TouchableOpacity
                testID={`featured-card-${featured.id}`}
                activeOpacity={0.85}
                onPress={() => {
                  if (featured.cta_url) Linking.openURL(featured.cta_url);
                }}
                style={styles.featuredCard}
              >
                <Image
                  source={{ uri: `data:image/jpeg;base64,${featured.image_base64}` }}
                  style={styles.featuredImage}
                />
                <LinearGradient
                  colors={["transparent", "rgba(28,28,30,0.9)"]}
                  locations={[0.35, 1]}
                  style={styles.featuredScrim}
                />
                <View style={styles.featuredBadge}>
                  <Ionicons name="storefront" size={11} color={theme.colors.onBrandPrimary} />
                  <Text style={styles.featuredBadgeText}>Sponsored</Text>
                </View>
                <View style={styles.featuredInfo}>
                  <Text style={styles.featuredSponsor} numberOfLines={1}>
                    {featured.sponsor_name}
                  </Text>
                  <Text style={styles.featuredTitle} numberOfLines={3}>
                    {featured.title}
                  </Text>
                  {!!featured.cta_url && (
                    <View style={styles.featuredCta}>
                      <Text style={styles.featuredCtaText}>{featured.cta_label}</Text>
                      <Ionicons name="arrow-forward" size={14} color={theme.colors.onBrandPrimary} />
                    </View>
                  )}
                </View>
              </TouchableOpacity>
            ) : null
          }
          ListHeaderComponentStyle={featured ? { marginBottom: theme.spacing.lg } : undefined}
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={() => load()}
              tintColor={theme.colors.brand}
            />
          }
          ListEmptyComponent={
            !loading ? (
              <View style={styles.empty} testID="feed-empty">
                <Ionicons name="images-outline" size={48} color={theme.colors.onSurfaceTertiary} />
                <Text style={styles.emptyTitle}>No photos nearby yet</Text>
                <Text style={styles.emptyText}>
                  Be the first — capture something happening around you.
                </Text>
                <TouchableOpacity
                  style={styles.emptyBtn}
                  onPress={() => router.push("/(tabs)/capture")}
                  testID="feed-empty-cta"
                >
                  <Text style={styles.emptyBtnText}>Post a photo</Text>
                </TouchableOpacity>
              </View>
            ) : null
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.surface },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    paddingHorizontal: theme.spacing.xl,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing.md,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: "700",
    color: theme.colors.onSurface,
    letterSpacing: -0.5,
  },
  radiusBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 4,
  },
  radiusText: {
    color: theme.colors.onSurfaceTertiary,
    fontSize: theme.font.base,
  },
  refreshPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: theme.colors.brand,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: 10,
    borderRadius: theme.radius.pill,
    minWidth: 100,
    justifyContent: "center",
  },
  refreshText: {
    color: theme.colors.onBrandPrimary,
    fontWeight: "600",
    fontSize: theme.font.base,
  },
  radiusPanel: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: theme.spacing.xl,
    paddingBottom: theme.spacing.md,
  },
  radiusChip: {
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surfaceTertiary,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  radiusChipActive: {
    backgroundColor: theme.colors.brandTertiary,
    borderColor: theme.colors.brand,
  },
  radiusChipText: {
    color: theme.colors.onSurfaceTertiary,
    fontSize: theme.font.base,
    fontWeight: "500",
  },
  radiusChipTextActive: {
    color: theme.colors.onBrandTertiary,
    fontWeight: "700",
  },
  card: {
    backgroundColor: theme.colors.surfaceInverse,
    borderRadius: theme.radius.lg,
    overflow: "hidden",
    position: "relative",
  },
  postImage: { width: "100%", aspectRatio: 4 / 5, backgroundColor: "#000" },
  postScrim: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: "60%",
  },
  expireChip: {
    position: "absolute",
    top: theme.spacing.md,
    left: theme.spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: theme.colors.brandTertiary,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
  },
  expireText: {
    color: theme.colors.onBrandTertiary,
    fontSize: theme.font.sm,
    fontWeight: "600",
  },
  privacyChip: {
    position: "absolute",
    top: theme.spacing.md,
    right: theme.spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(28,28,30,0.55)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
  },
  privacyChipText: {
    color: theme.colors.onSurfaceInverse,
    fontSize: theme.font.sm,
    fontWeight: "600",
  },
  postInfo: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    padding: theme.spacing.lg,
  },
  postAuthorRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatarCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.brand,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarImg: { width: "100%", height: "100%" },
  avatarInitial: {
    color: theme.colors.onBrandPrimary,
    fontWeight: "700",
    fontSize: theme.font.lg,
  },
  author: {
    color: theme.colors.onSurfaceInverse,
    fontWeight: "700",
    fontSize: theme.font.lg,
  },
  meta: {
    color: "rgba(249,249,247,0.75)",
    fontSize: theme.font.sm,
  },
  caption: {
    color: theme.colors.onSurfaceInverse,
    fontSize: theme.font.base,
    marginTop: theme.spacing.sm,
    lineHeight: 20,
  },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.spacing.xl,
    paddingVertical: theme.spacing.xxxl,
    gap: theme.spacing.md,
  },
  emptyTitle: {
    fontSize: theme.font.xl,
    fontWeight: "700",
    color: theme.colors.onSurface,
    marginTop: theme.spacing.sm,
  },
  emptyText: {
    color: theme.colors.onSurfaceTertiary,
    textAlign: "center",
    fontSize: theme.font.base,
  },
  emptyBtn: {
    marginTop: theme.spacing.md,
    backgroundColor: theme.colors.brand,
    paddingHorizontal: theme.spacing.xl,
    paddingVertical: 12,
    borderRadius: theme.radius.pill,
  },
  emptyBtnText: {
    color: theme.colors.onBrandPrimary,
    fontWeight: "600",
    fontSize: theme.font.base,
  },
  featuredCard: {
    backgroundColor: theme.colors.surfaceInverse,
    borderRadius: theme.radius.lg,
    overflow: "hidden",
    position: "relative",
  },
  featuredImage: { width: "100%", aspectRatio: 16 / 9 },
  featuredScrim: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    top: 0,
  },
  featuredBadge: {
    position: "absolute",
    top: theme.spacing.md,
    left: theme.spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: theme.colors.brand,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
  },
  featuredBadgeText: {
    color: theme.colors.onBrandPrimary,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  featuredInfo: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    padding: theme.spacing.lg,
  },
  featuredSponsor: {
    color: "rgba(249,249,247,0.8)",
    fontSize: theme.font.sm,
    fontWeight: "600",
    marginBottom: 4,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  featuredTitle: {
    color: theme.colors.onSurfaceInverse,
    fontSize: theme.font.lg,
    fontWeight: "700",
    lineHeight: 22,
  },
  featuredCta: {
    marginTop: theme.spacing.md,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: theme.colors.brand,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
  },
  featuredCtaText: {
    color: theme.colors.onBrandPrimary,
    fontSize: theme.font.base,
    fontWeight: "700",
  },
});
