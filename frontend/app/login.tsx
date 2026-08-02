import { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Link, useRouter } from "expo-router";
import { useAuth } from "@/src/auth";
import { theme } from "@/src/theme";

export default function Login() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { signIn } = useAuth();
  const router = useRouter();

  const submit = async () => {
    setError("");
    if (!username.trim() || !password) {
      setError("Enter your username and password");
      return;
    }
    setLoading(true);
    try {
      await signIn(username.trim(), password);
      router.replace("/(tabs)");
    } catch (e: any) {
      setError(e?.message || "Login failed");
    } finally {
      setLoading(false);
      setPassword("");
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <KeyboardAwareScrollView
        contentContainerStyle={styles.scroll}
        bottomOffset={20}
      >
        <View style={styles.header}>
          <Text style={styles.brand}>Nearby</Text>
          <Text style={styles.title}>Welcome back</Text>
          <Text style={styles.subtitle}>
            Sign in to see photos posted around you.
          </Text>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Username</Text>
          <TextInput
            value={username}
            onChangeText={setUsername}
            style={styles.input}
            placeholder="e.g. alex"
            placeholderTextColor={theme.colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            testID="login-username-input"
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Password</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            style={styles.input}
            placeholder="At least 6 characters"
            placeholderTextColor={theme.colors.muted}
            secureTextEntry
            testID="login-password-input"
          />
        </View>

        {!!error && (
          <Text style={styles.error} testID="login-error">
            {error}
          </Text>
        )}

        <TouchableOpacity
          onPress={submit}
          disabled={loading}
          style={[styles.cta, loading && { opacity: 0.6 }]}
          testID="login-submit-btn"
          activeOpacity={0.85}
        >
          {loading ? (
            <ActivityIndicator color={theme.colors.onBrandPrimary} />
          ) : (
            <Text style={styles.ctaText}>Sign in</Text>
          )}
        </TouchableOpacity>

        <View style={styles.footer}>
          <Text style={styles.footerText}>New to Nearby? </Text>
          <Link href="/register" asChild>
            <TouchableOpacity testID="login-go-register-btn">
              <Text style={styles.link}>Create an account</Text>
            </TouchableOpacity>
          </Link>
        </View>
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.surface },
  scroll: {
    paddingHorizontal: theme.spacing.xl,
    paddingTop: theme.spacing.xxl,
    paddingBottom: theme.spacing.xl,
  },
  header: { marginBottom: theme.spacing.xxl },
  brand: {
    color: theme.colors.brand,
    fontSize: theme.font.lg,
    fontWeight: "700",
    letterSpacing: 1,
    marginBottom: theme.spacing.xl,
  },
  title: {
    color: theme.colors.onSurface,
    fontSize: 32,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  subtitle: {
    color: theme.colors.onSurfaceTertiary,
    marginTop: theme.spacing.sm,
    fontSize: theme.font.lg,
  },
  field: { marginBottom: theme.spacing.lg },
  label: {
    color: theme.colors.onSurfaceTertiary,
    fontSize: theme.font.base,
    marginBottom: theme.spacing.sm,
    fontWeight: "500",
  },
  input: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    height: 52,
    paddingHorizontal: theme.spacing.lg,
    fontSize: theme.font.lg,
    color: theme.colors.onSurface,
  },
  error: {
    color: theme.colors.error,
    marginBottom: theme.spacing.md,
    fontSize: theme.font.base,
  },
  cta: {
    marginTop: theme.spacing.md,
    backgroundColor: theme.colors.brand,
    height: 54,
    borderRadius: theme.radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  ctaText: {
    color: theme.colors.onBrandPrimary,
    fontSize: theme.font.lg,
    fontWeight: "600",
  },
  footer: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: theme.spacing.xl,
  },
  footerText: { color: theme.colors.onSurfaceTertiary, fontSize: theme.font.base },
  link: {
    color: theme.colors.brand,
    fontSize: theme.font.base,
    fontWeight: "600",
  },
});
