import { useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  TouchableOpacity,
  FlatList,
  Image,
  ListRenderItem,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { storage } from "@/src/utils/storage";
import { theme } from "@/src/theme";

const { width, height } = Dimensions.get("window");

type Slide = {
  key: string;
  image: string;
  title: string;
  subtitle: string;
};

const SLIDES: Slide[] = [
  {
    key: "s1",
    image:
      "https://images.unsplash.com/photo-1593266432400-4ee632e15d6d?crop=entropy&cs=srgb&fm=jpg&ixid=M3w3NTY2NzF8MHwxfHNlYXJjaHwxfHxtaW5pbWFsaXN0JTIwbmVpZ2hib3Job29kJTIwbWFwJTIwcGluJTIwYWVyaWFsJTIwdmlld3xlbnwwfHx8fDE3ODU2OTUzMjd8MA&ixlib=rb-4.1.0&q=85",
    title: "See what's happening within 500m of you",
    subtitle:
      "Nearby shows photos posted by people in your immediate neighborhood — nothing from across town, nothing global.",
  },
  {
    key: "s2",
    image:
      "https://images.unsplash.com/photo-1637008336770-b95d637fd5fa?crop=entropy&cs=srgb&fm=jpg&ixid=M3w3NTY2OTV8MHwxfHNlYXJjaHwxfHxtaW5pbWFsaXN0JTIwc2hpZWxkJTIwbG9jayUyMGFic3RyYWN0fGVufDB8fHx8MTc4NTY5NTMyN3ww&ixlib=rb-4.1.0&q=85",
    title: "Pick who sees each photo — before you send it",
    subtitle:
      "Every post has a one-tap toggle: Public nearby, Friends only, or Just me. No hidden defaults, no post-publish scrambling.",
  },
  {
    key: "s3",
    image:
      "https://images.unsplash.com/photo-1555255675-1d2d8db2d191?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjY2NzZ8MHwxfHNlYXJjaHwxfHxtaW5pbWFsaXN0JTIwYWJzdHJhY3QlMjBob3VyJTIwZ2xhc3MlMjB0aW1lfGVufDB8fHx8MTc4NTY5NTMyN3ww&ixlib=rb-4.1.0&q=85",
    title: "Posts vanish in 1–24 hours — you choose",
    subtitle:
      "Nothing stays forever. Refresh the feed when you feel like it — no notifications hounding you.",
  },
];

export default function Onboarding() {
  const listRef = useRef<FlatList<Slide>>(null);
  const [index, setIndex] = useState(0);
  const router = useRouter();

  const finish = async () => {
    await storage.setItem("nearby.onboarded", true);
    router.replace("/login");
  };

  const next = () => {
    if (index < SLIDES.length - 1) {
      listRef.current?.scrollToIndex({ index: index + 1, animated: true });
      setIndex(index + 1);
    } else {
      finish();
    }
  };

  const renderItem: ListRenderItem<Slide> = ({ item }) => (
    <View style={styles.slide}>
      <Image source={{ uri: item.image }} style={styles.image} />
      <LinearGradient
        colors={["transparent", "rgba(28,28,30,0.4)", "rgba(28,28,30,0.95)"]}
        locations={[0, 0.5, 1]}
        style={styles.scrim}
      />
      <View style={styles.textWrap}>
        <Text style={styles.title} testID={`onboarding-title-${item.key}`}>
          {item.title}
        </Text>
        <Text style={styles.subtitle}>{item.subtitle}</Text>
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      <FlatList
        ref={listRef}
        data={SLIDES}
        keyExtractor={(s) => s.key}
        renderItem={renderItem}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => {
          const i = Math.round(e.nativeEvent.contentOffset.x / width);
          setIndex(i);
        }}
      />
      <SafeAreaView edges={["bottom"]} style={styles.footer}>
        <View style={styles.dots}>
          {SLIDES.map((s, i) => (
            <View
              key={s.key}
              style={[styles.dot, i === index && styles.dotActive]}
            />
          ))}
        </View>
        <TouchableOpacity
          style={styles.cta}
          onPress={next}
          testID="onboarding-next-btn"
          activeOpacity={0.85}
        >
          <Text style={styles.ctaText}>
            {index === SLIDES.length - 1 ? "Get Started" : "Next"}
          </Text>
        </TouchableOpacity>
        {index < SLIDES.length - 1 && (
          <TouchableOpacity
            onPress={finish}
            testID="onboarding-skip-btn"
            style={styles.skip}
          >
            <Text style={styles.skipText}>Skip</Text>
          </TouchableOpacity>
        )}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.surfaceInverse },
  slide: { width, height, position: "relative" },
  image: { position: "absolute", top: 0, left: 0, width, height, resizeMode: "cover" },
  scrim: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  textWrap: {
    position: "absolute",
    left: theme.spacing.xl,
    right: theme.spacing.xl,
    bottom: 220,
  },
  title: {
    color: theme.colors.onSurfaceInverse,
    fontSize: 30,
    fontWeight: "700",
    letterSpacing: -0.5,
    lineHeight: 36,
    marginBottom: theme.spacing.md,
  },
  subtitle: {
    color: "rgba(249,249,247,0.85)",
    fontSize: theme.font.lg,
    lineHeight: 22,
  },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: theme.spacing.xl,
    paddingBottom: theme.spacing.lg,
  },
  dots: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
    marginBottom: theme.spacing.lg,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(249,249,247,0.35)",
  },
  dotActive: { backgroundColor: theme.colors.brand, width: 24 },
  cta: {
    backgroundColor: theme.colors.brand,
    borderRadius: theme.radius.pill,
    height: 54,
    alignItems: "center",
    justifyContent: "center",
  },
  ctaText: {
    color: theme.colors.onBrandPrimary,
    fontSize: theme.font.lg,
    fontWeight: "600",
  },
  skip: { alignItems: "center", paddingVertical: theme.spacing.md },
  skipText: { color: "rgba(249,249,247,0.6)", fontSize: theme.font.base },
});
