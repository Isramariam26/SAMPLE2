import { useEffect } from "react";
import { View, ActivityIndicator, StyleSheet } from "react-native";
import { useRouter } from "expo-router";
import { storage } from "@/src/utils/storage";
import { useAuth } from "@/src/auth";
import { theme } from "@/src/theme";

const ONBOARDING_KEY = "nearby.onboarded";

export default function Index() {
  const router = useRouter();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (loading) return;
    (async () => {
      const done = await storage.getItem<boolean>(ONBOARDING_KEY, false);
      if (!done) {
        router.replace("/onboarding");
      } else if (!user) {
        router.replace("/login");
      } else {
        router.replace("/(tabs)");
      }
    })();
  }, [loading, user, router]);

  return (
    <View style={styles.container} testID="root-splash">
      <ActivityIndicator color={theme.colors.brand} size="large" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface,
  },
});
