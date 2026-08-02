import { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { api, Friend, Post } from "@/src/api";
import { useAuth } from "@/src/auth";
import { theme } from "@/src/theme";

export default function ProfileScreen() {
  const { user, signOut, refresh } = useAuth();
  const router = useRouter();
  const [friends, setFriends] = useState<Friend[]>([]);
  const [myPosts, setMyPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [f, p] = await Promise.all([api.getFriends(), api.myPosts()]);
      setFriends(f);
      setMyPosts(p);
    } catch {}
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useEffect(() => {
    refresh();
  }, [refresh]);

  const changeAvatar = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.5,
      base64: true,
      allowsEditing: true,
      aspect: [1, 1],
    });
    if (!res.canceled && res.assets[0]?.base64) {
      try {
        await api.updateProfile({ avatar_base64: res.assets[0].base64 });
        await refresh();
      } catch {}
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={load}
            tintColor={theme.colors.brand}
          />
        }
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={changeAvatar}
            style={styles.avatarBig}
            testID="profile-avatar-btn"
          >
            {user?.avatar_base64 ? (
              <Image
                source={{ uri: `data:image/jpeg;base64,${user.avatar_base64}` }}
                style={styles.avatarBigImg}
              />
            ) : (
              <Text style={styles.avatarBigInitial}>
                {user?.display_name?.[0]?.toUpperCase() || "?"}
              </Text>
            )}
            <View style={styles.avatarEdit}>
              <Ionicons name="camera" size={14} color={theme.colors.onBrandPrimary} />
            </View>
          </TouchableOpacity>
          <Text style={styles.name} testID="profile-name">
            {user?.display_name}
          </Text>
          <Text style={styles.username}>@{user?.username}</Text>

          <View style={styles.stats}>
            <View style={styles.stat}>
              <Text style={styles.statNum}>{myPosts.length}</Text>
              <Text style={styles.statLbl}>Active posts</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.stat}>
              <Text style={styles.statNum}>{friends.length}</Text>
              <Text style={styles.statLbl}>Friends</Text>
            </View>
          </View>
        </View>

        <TouchableOpacity
          style={styles.friendsBtn}
          onPress={() => router.push("/friends")}
          testID="profile-manage-friends-btn"
        >
          <Ionicons name="people" size={18} color={theme.colors.onSurface} />
          <Text style={styles.friendsBtnText}>Manage friends</Text>
          <Ionicons
            name="chevron-forward"
            size={18}
            color={theme.colors.onSurfaceTertiary}
          />
        </TouchableOpacity>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Your active posts</Text>
          {loading && myPosts.length === 0 ? (
            <ActivityIndicator color={theme.colors.brand} style={{ marginTop: 12 }} />
          ) : myPosts.length === 0 ? (
            <Text style={styles.emptyText}>
              You haven&apos;t posted anything yet.
            </Text>
          ) : (
            <View style={styles.postGrid}>
              {myPosts.map((p) => (
                <View key={p.id} style={styles.postThumb} testID={`my-post-${p.id}`}>
                  <Image
                    source={{ uri: `data:image/jpeg;base64,${p.image_base64}` }}
                    style={styles.postThumbImg}
                  />
                  <TouchableOpacity
                    style={styles.postThumbDelete}
                    onPress={async () => {
                      await api.deletePost(p.id);
                      load();
                    }}
                    testID={`delete-post-${p.id}`}
                  >
                    <Ionicons name="trash" size={14} color="#fff" />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}
        </View>

        <TouchableOpacity
          onPress={async () => {
            await signOut();
            router.replace("/login");
          }}
          style={styles.logoutBtn}
          testID="profile-logout-btn"
        >
          <Ionicons name="log-out-outline" size={18} color={theme.colors.error} />
          <Text style={styles.logoutText}>Log out</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.surface },
  header: {
    alignItems: "center",
    paddingTop: theme.spacing.xl,
    paddingBottom: theme.spacing.xl,
  },
  avatarBig: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: theme.colors.brand,
    alignItems: "center",
    justifyContent: "center",
    overflow: "visible",
  },
  avatarBigImg: { width: 96, height: 96, borderRadius: 48 },
  avatarBigInitial: {
    color: theme.colors.onBrandPrimary,
    fontSize: 36,
    fontWeight: "700",
  },
  avatarEdit: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: theme.colors.brand,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: theme.colors.surface,
  },
  name: {
    fontSize: theme.font.xxl,
    fontWeight: "700",
    color: theme.colors.onSurface,
    marginTop: theme.spacing.md,
  },
  username: {
    color: theme.colors.onSurfaceTertiary,
    fontSize: theme.font.lg,
  },
  stats: {
    flexDirection: "row",
    marginTop: theme.spacing.lg,
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.lg,
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.xl,
    gap: theme.spacing.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  stat: { alignItems: "center", minWidth: 80 },
  statNum: {
    fontSize: theme.font.xxl,
    fontWeight: "700",
    color: theme.colors.onSurface,
  },
  statLbl: {
    fontSize: theme.font.sm,
    color: theme.colors.onSurfaceTertiary,
  },
  statDivider: {
    width: 1,
    backgroundColor: theme.colors.divider,
  },
  friendsBtn: {
    marginHorizontal: theme.spacing.xl,
    padding: theme.spacing.lg,
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.md,
  },
  friendsBtnText: {
    flex: 1,
    fontSize: theme.font.lg,
    fontWeight: "600",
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
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: theme.spacing.md,
  },
  emptyText: {
    color: theme.colors.onSurfaceTertiary,
    fontSize: theme.font.base,
    paddingVertical: theme.spacing.md,
  },
  postGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  postThumb: {
    width: "31.5%",
    aspectRatio: 1,
    borderRadius: theme.radius.md,
    overflow: "hidden",
    backgroundColor: "#000",
    position: "relative",
  },
  postThumbImg: { width: "100%", height: "100%" },
  postThumbDelete: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
  },
  logoutBtn: {
    marginTop: theme.spacing.xl,
    marginHorizontal: theme.spacing.xl,
    padding: theme.spacing.lg,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: theme.spacing.sm,
  },
  logoutText: {
    color: theme.colors.error,
    fontSize: theme.font.lg,
    fontWeight: "600",
  },
});
