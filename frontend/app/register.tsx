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

export default function Register() {
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { signUp } = useAuth();
  const router = useRouter();

  const submit = async () => {
    setError("");
    if (username.trim().length < 3) {
      setError("Username must be at least 3 characters");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters");
      return;
    }
    setLoading(true);
    try {
      await signUp(username.trim(), password, displayName.trim() || undefined);
      router.replace("/(tabs)");
    } catch (e: any) {
      setError(e?.message || "Registration failed");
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
          <Text style={styles.title}>Create your account</Text>
          <Text style={styles.subtitle}>
            Only a username and password — no email, no phone.
          </Text>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Username</Text>
          <TextInput
            value={username}
            onChangeText={setUsername}
            style={styles.input}
            placeholder="Letters, numbers, . _ -"
            placeholderTextColor={theme.colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            testID="register-username-input"
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Display name (optional)</Text>
          <TextInput
            value={displayName}
            onChangeText={setDisplayName}
            style={styles.input}
            placeholder="How friends see you"
            placeholderTextColor={theme.colors.muted}
            testID="register-display-input"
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
            testID="register-password-input"
          />
        </View>

        {!!error && (
          <Text style={styles.error} testID="register-error">
            {error}
          </Text>
        )}

        <TouchableOpacity
          onPress={submit}
          disabled={loading}
          style={[styles.cta, loading && { opacity: 0.6 }]}
          testID="register-submit-btn"
          activeOpacity={0.85}
        >
          {loading ? (
            <ActivityIndicator color={theme.colors.onBrandPrimary} />
          ) : (
            <Text style={styles.ctaText}>Create account</Text>
          )}
        </TouchableOpacity>

        <View style={styles.footer}>
          <Text style={styles.footerText}>Already have an account? </Text>
          <Link href="/login" asChild>
            <TouchableOpacity testID="register-go-login-btn">
              <Text style={styles.link}>Sign in</Text>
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
