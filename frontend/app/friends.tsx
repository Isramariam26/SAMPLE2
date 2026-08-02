import { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Image,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { api, Friend, User } from "@/src/api";
import { theme } from "@/src/theme";

export default function FriendsScreen() {
  const router = useRouter();
  const [friends, setFriends] = useState<Friend[]>([]);
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [searching, setSearching] = useState(false);
  const [loading, setLoading] = useState(false);

  const loadFriends = useCallback(async () => {
    setLoading(true);
    try {
      const f = await api.getFriends();
      setFriends(f);
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => {
    loadFriends();
  }, [loadFriends]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 1) {
      setSearchResults([]);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const r = await api.searchUsers(q);
        if (!cancelled) setSearchResults(r);
      } catch {
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query]);

  const add = async (id: string) => {
    try {
      await api.addFriend(id);
      setQuery("");
      setSearchResults([]);
      await loadFriends();
    } catch {}
  };

  const remove = async (id: string) => {
    try {
      await api.removeFriend(id);
      await loadFriends();
    } catch {}
  };

  const friendIds = new Set(friends.map((f) => f.id));

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <View style={styles.topBar}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backBtn}
          testID="friends-back-btn"
        >
          <Ionicons name="chevron-back" size={22} color={theme.colors.onSurface} />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Friends</Text>
        <View style={{ width: 40 }} />
      </View>

      <KeyboardAwareScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        bottomOffset={20}
      >
        <View style={styles.searchWrap}>
          <Ionicons name="search" size={18} color={theme.colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search by username"
            placeholderTextColor={theme.colors.muted}
            style={styles.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
            testID="friends-search-input"
          />
          {searching && <ActivityIndicator size="small" color={theme.colors.brand} />}
        </View>

        {searchResults.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Search results</Text>
            {searchResults.map((u) => (
              <View key={u.id} style={styles.row}>
                <View style={styles.avatar}>
                  {u.avatar_base64 ? (
                    <Image
                      source={{ uri: `data:image/jpeg;base64,${u.avatar_base64}` }}
                      style={styles.avatarImg}
                    />
                  ) : (
                    <Text style={styles.avatarInitial}>
                      {u.display_name?.[0]?.toUpperCase() || "?"}
                    </Text>
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowName}>{u.display_name}</Text>
                  <Text style={styles.rowSub}>@{u.username}</Text>
                </View>
                {friendIds.has(u.id) ? (
                  <View style={styles.addedPill}>
                    <Ionicons name="checkmark" size={14} color={theme.colors.success} />
                    <Text style={styles.addedText}>Added</Text>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={styles.addBtn}
                    onPress={() => add(u.id)}
                    testID={`add-friend-${u.username}`}
                  >
                    <Text style={styles.addBtnText}>Add</Text>
                  </TouchableOpacity>
                )}
              </View>
            ))}
          </View>
        )}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            My friends ({friends.length})
          </Text>
          {loading && friends.length === 0 ? (
            <ActivityIndicator color={theme.colors.brand} style={{ marginTop: 12 }} />
          ) : friends.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons
                name="person-add-outline"
                size={40}
                color={theme.colors.onSurfaceTertiary}
              />
              <Text style={styles.emptyText}>
                No friends yet. Search above to add people you meet.
              </Text>
            </View>
          ) : (
            friends.map((f) => (
              <View key={f.id} style={styles.row} testID={`friend-${f.username}`}>
                <View style={styles.avatar}>
                  {f.avatar_base64 ? (
                    <Image
                      source={{ uri: `data:image/jpeg;base64,${f.avatar_base64}` }}
                      style={styles.avatarImg}
                    />
                  ) : (
                    <Text style={styles.avatarInitial}>
                      {f.display_name?.[0]?.toUpperCase() || "?"}
                    </Text>
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowName}>{f.display_name}</Text>
                  <Text style={styles.rowSub}>@{f.username}</Text>
                </View>
                <TouchableOpacity
                  onPress={() => remove(f.id)}
                  style={styles.removeBtn}
                  testID={`remove-friend-${f.username}`}
                >
                  <Ionicons
                    name="close"
                    size={18}
                    color={theme.colors.onSurfaceTertiary}
                  />
                </TouchableOpacity>
              </View>
            ))
          )}
        </View>
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.surface },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  topTitle: {
    fontSize: theme.font.lg,
    fontWeight: "700",
    color: theme.colors.onSurface,
  },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.sm,
    marginHorizontal: theme.spacing.xl,
    paddingHorizontal: theme.spacing.md,
    height: 46,
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginTop: theme.spacing.md,
  },
  searchInput: {
    flex: 1,
    fontSize: theme.font.lg,
    color: theme.colors.onSurface,
  },
  section: {
    marginTop: theme.spacing.xl,
    paddingHorizontal: theme.spacing.xl,
  },
  sectionTitle: {
    fontSize: theme.font.base,
    fontWeight: "600",
    color: theme.colors.onSurfaceTertiary,
    marginBottom: theme.spacing.md,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.md,
    paddingVertical: theme.spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.divider,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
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
  rowName: {
    fontSize: theme.font.lg,
    fontWeight: "600",
    color: theme.colors.onSurface,
  },
  rowSub: { fontSize: theme.font.base, color: theme.colors.onSurfaceTertiary },
  addBtn: {
    backgroundColor: theme.colors.brand,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
  },
  addBtnText: {
    color: theme.colors.onBrandPrimary,
    fontWeight: "600",
    fontSize: theme.font.base,
  },
  addedPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surfaceTertiary,
  },
  addedText: {
    color: theme.colors.success,
    fontSize: theme.font.base,
    fontWeight: "600",
  },
  removeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: theme.colors.surfaceTertiary,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: {
    alignItems: "center",
    paddingVertical: theme.spacing.xxxl,
    gap: theme.spacing.md,
  },
  emptyText: {
    color: theme.colors.onSurfaceTertiary,
    textAlign: "center",
    fontSize: theme.font.base,
    paddingHorizontal: theme.spacing.xl,
  },
});
