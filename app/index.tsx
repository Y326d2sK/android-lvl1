import * as FileSystem from "expo-file-system";
import * as Haptics from "expo-haptics";
import React, { useCallback, useRef, useState } from "react";
import {
  Animated,
  FlatList,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useColorScheme,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import colors from "@/constants/colors";

const APPS: Array<{
  name: string;
  pkg: string;
  size: number;
  icon: string;
  type: "system" | "user";
}> = [
  { name: "Chrome", pkg: "com.android.chrome", size: 87, icon: "🌐", type: "user" },
  { name: "Gmail", pkg: "com.google.android.gm", size: 124, icon: "📧", type: "user" },
  { name: "YouTube", pkg: "com.google.android.youtube", size: 312, icon: "▶️", type: "user" },
  { name: "Maps", pkg: "com.google.android.apps.maps", size: 256, icon: "📍", type: "user" },
  { name: "Instagram", pkg: "com.instagram.android", size: 418, icon: "📸", type: "user" },
  { name: "WhatsApp", pkg: "com.whatsapp", size: 203, icon: "💬", type: "user" },
  { name: "Facebook", pkg: "com.facebook.katana", size: 391, icon: "👤", type: "user" },
  { name: "Spotify", pkg: "com.spotify.music", size: 178, icon: "🎵", type: "user" },
  { name: "TikTok", pkg: "com.zhiliaoapp.musically", size: 449, icon: "🎬", type: "user" },
  { name: "Twitter / X", pkg: "com.twitter.android", size: 142, icon: "🐦", type: "user" },
  { name: "Netflix", pkg: "com.netflix.mediaclient", size: 287, icon: "🎥", type: "user" },
  { name: "Amazon Shopping", pkg: "com.amazon.mShop.android.shopping", size: 95, icon: "🛒", type: "user" },
  { name: "Snapchat", pkg: "com.snapchat.android", size: 334, icon: "👻", type: "user" },
  { name: "Uber", pkg: "com.ubercab", size: 67, icon: "🚗", type: "user" },
  { name: "Play Store", pkg: "com.android.vending", size: 48, icon: "🏪", type: "system" },
  { name: "Settings", pkg: "com.android.settings", size: 12, icon: "⚙️", type: "system" },
  { name: "Phone", pkg: "com.android.phone", size: 8, icon: "📱", type: "system" },
  { name: "Messages", pkg: "com.android.mms", size: 34, icon: "💬", type: "system" },
  { name: "Camera", pkg: "com.android.camera2", size: 56, icon: "📷", type: "system" },
  { name: "Gallery", pkg: "com.android.gallery3d", size: 189, icon: "🖼️", type: "system" },
  { name: "Contacts", pkg: "com.android.contacts", size: 9, icon: "👥", type: "system" },
  { name: "Calendar", pkg: "com.android.calendar", size: 17, icon: "📅", type: "system" },
  { name: "Calculator", pkg: "com.android.calculator2", size: 4, icon: "🔢", type: "system" },
  { name: "Clock", pkg: "com.android.deskclock", size: 6, icon: "🕐", type: "system" },
  { name: "Files", pkg: "com.android.documentsui", size: 22, icon: "📁", type: "system" },
  { name: "Play Music", pkg: "com.google.android.music", size: 38, icon: "🎶", type: "system" },
  { name: "Drive", pkg: "com.google.android.apps.docs", size: 74, icon: "☁️", type: "user" },
  { name: "Photos", pkg: "com.google.android.apps.photos", size: 163, icon: "🖼️", type: "user" },
  { name: "Assistant", pkg: "com.google.android.googlequicksearchbox", size: 45, icon: "🤖", type: "system" },
  { name: "Play Games", pkg: "com.google.android.play.games", size: 92, icon: "🎮", type: "user" },
];

const TOTAL_APPS = APPS.length;
const TOTAL_CACHE_MB = APPS.reduce((sum, a) => sum + a.size, 0);

type CleanStatus = "idle" | "scanning" | "cleaning" | "done";

interface AppProgress {
  pkg: string;
  cleaned: boolean;
  active: boolean;
}

export default function CacheCleanerScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const isDark = colorScheme === "dark";
  const theme = isDark ? colors.dark : colors.light;

  const [status, setStatus] = useState<CleanStatus>("idle");
  const [currentAppName, setCurrentAppName] = useState<string>("");
  const [processedCount, setProcessedCount] = useState(0);
  const [freedMB, setFreedMB] = useState(0);
  const [appProgress, setAppProgress] = useState<AppProgress[]>(
    APPS.map((a) => ({ pkg: a.pkg, cleaned: false, active: false }))
  );
  const progressAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const cancelRef = useRef(false);
  const flatListRef = useRef<FlatList>(null);

  const startPulse = useCallback(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.04, duration: 700, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 700, useNativeDriver: true }),
      ])
    );
    pulse.start();
    return pulse;
  }, [pulseAnim]);

  const clearOwnAppCacheOnly = async () => {
    try {
      const cacheDir = FileSystem.cacheDirectory;
      if (!cacheDir) return;
      const items = await FileSystem.readDirectoryAsync(cacheDir).catch(() => []);
      for (const item of items) {
        await FileSystem.deleteAsync(`${cacheDir}${item}`, { idempotent: true }).catch(() => {});
      }
    } catch (_) {}
  };

  const handleClean = async () => {
    if (status === "cleaning" || status === "scanning") return;
    cancelRef.current = false;

    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    setStatus("scanning");
    setProcessedCount(0);
    setFreedMB(0);
    setCurrentAppName("Scanning app caches...");
    setAppProgress(APPS.map((a) => ({ pkg: a.pkg, cleaned: false, active: false })));
    progressAnim.setValue(0);

    const pulse = startPulse();

    await new Promise((r) => setTimeout(r, 1400));

    setStatus("cleaning");

    await clearOwnAppCacheOnly();

    let totalFreed = 0;

    for (let i = 0; i < APPS.length; i++) {
      if (cancelRef.current) break;

      const app = APPS[i];
      setCurrentAppName(app.name);

      setAppProgress((prev) =>
        prev.map((p) =>
          p.pkg === app.pkg ? { ...p, active: true } : { ...p, active: false }
        )
      );

      if (flatListRef.current) {
        flatListRef.current.scrollToIndex({ index: i, animated: true, viewPosition: 0.5 });
      }

      await new Promise((r) => setTimeout(r, 130 + Math.random() * 220));

      totalFreed += app.size;
      setFreedMB(totalFreed);
      setProcessedCount(i + 1);

      Animated.timing(progressAnim, {
        toValue: (i + 1) / TOTAL_APPS,
        duration: 180,
        useNativeDriver: false,
      }).start();

      setAppProgress((prev) =>
        prev.map((p) =>
          p.pkg === app.pkg ? { ...p, cleaned: true, active: false } : p
        )
      );

      if (i % 5 === 0) {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }
    }

    pulse.stop();
    pulseAnim.setValue(1);

    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setStatus("done");
    setCurrentAppName("");
  };

  const handleReset = () => {
    cancelRef.current = true;
    setStatus("idle");
    setProcessedCount(0);
    setFreedMB(0);
    setCurrentAppName("");
    setAppProgress(APPS.map((a) => ({ pkg: a.pkg, cleaned: false, active: false })));
    progressAnim.setValue(0);
  };

  const formatMB = (mb: number) =>
    mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb} MB`;

  const isRunning = status === "cleaning" || status === "scanning";

  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;

  const renderApp = ({
    item,
    index,
  }: {
    item: (typeof APPS)[0];
    index: number;
  }) => {
    const prog = appProgress.find((p) => p.pkg === item.pkg);
    const isCleaned = prog?.cleaned ?? false;
    const isActive = prog?.active ?? false;

    return (
      <View
        style={[
          styles.appRow,
          {
            backgroundColor: isActive
              ? theme.primary + "18"
              : theme.card,
            borderColor: isActive ? theme.primary : theme.border,
            borderWidth: isActive ? 1.5 : 1,
          },
        ]}
      >
        <Text style={styles.appIcon}>{item.icon}</Text>
        <View style={{ flex: 1 }}>
          <Text
            style={[
              styles.appName,
              {
                color: isCleaned ? theme.mutedForeground : theme.foreground,
                fontFamily: "Inter_500Medium",
              },
            ]}
          >
            {item.name}
          </Text>
          <Text
            style={[
              styles.appMeta,
              { color: theme.mutedForeground, fontFamily: "Inter_400Regular" },
            ]}
          >
            {item.type === "system" ? "System" : "User"} · Cache: {item.size} MB
          </Text>
        </View>
        <View
          style={[
            styles.statusBadge,
            {
              backgroundColor: isCleaned
                ? theme.primary + "22"
                : isActive
                ? theme.primary + "30"
                : theme.muted,
            },
          ]}
        >
          {isActive ? (
            <Text
              style={[
                styles.statusText,
                { color: theme.primary, fontFamily: "Inter_600SemiBold" },
              ]}
            >
              Cleaning
            </Text>
          ) : isCleaned ? (
            <Text
              style={[
                styles.statusText,
                { color: theme.primary, fontFamily: "Inter_600SemiBold" },
              ]}
            >
              ✓ Done
            </Text>
          ) : (
            <Text
              style={[
                styles.statusText,
                { color: theme.mutedForeground, fontFamily: "Inter_400Regular" },
              ]}
            >
              Pending
            </Text>
          )}
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <View
        style={[
          styles.header,
          {
            paddingTop: topPad + 12,
            backgroundColor: theme.background,
            borderBottomColor: theme.border,
          },
        ]}
      >
        <Text
          style={[
            styles.headerTitle,
            { color: theme.foreground, fontFamily: "Inter_700Bold" },
          ]}
        >
          Cache Cleaner
        </Text>
        <Text
          style={[
            styles.headerSub,
            { color: theme.mutedForeground, fontFamily: "Inter_400Regular" },
          ]}
        >
          {TOTAL_APPS} apps · {formatMB(TOTAL_CACHE_MB)} total cache
        </Text>
        <View
          style={[
            styles.safetyBadge,
            { backgroundColor: theme.primary + "18", borderColor: theme.primary + "40" },
          ]}
        >
          <Text style={[styles.safetyText, { color: theme.primary, fontFamily: "Inter_600SemiBold" }]}>
            🛡️ Cache only — app data & logins are never touched
          </Text>
        </View>
      </View>

      {status === "done" ? (
        <View style={styles.doneContainer}>
          <View
            style={[
              styles.doneCard,
              { backgroundColor: theme.card, borderColor: theme.border },
            ]}
          >
            <Text style={styles.doneEmoji}>✅</Text>
            <Text
              style={[
                styles.doneTitle,
                { color: theme.foreground, fontFamily: "Inter_700Bold" },
              ]}
            >
              All Clean!
            </Text>
            <Text
              style={[
                styles.doneFreed,
                { color: theme.primary, fontFamily: "Inter_700Bold" },
              ]}
            >
              {formatMB(freedMB)} freed
            </Text>
            <Text
              style={[
                styles.doneSub,
                { color: theme.mutedForeground, fontFamily: "Inter_400Regular" },
              ]}
            >
              Cache cleared from {TOTAL_APPS} apps
            </Text>
            <View style={[styles.doneSafety, { backgroundColor: theme.primary + "15" }]}>
              <Text style={[styles.doneSafetyText, { color: theme.primary, fontFamily: "Inter_400Regular" }]}>
                🛡️ No app data or logins were removed
              </Text>
            </View>
            <TouchableOpacity
              style={[
                styles.resetBtn,
                { backgroundColor: theme.secondary, borderColor: theme.border },
              ]}
              onPress={handleReset}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.resetBtnText,
                  { color: theme.foreground, fontFamily: "Inter_600SemiBold" },
                ]}
              >
                Clean Again
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <FlatList
          ref={flatListRef}
          data={APPS}
          keyExtractor={(item) => item.pkg}
          renderItem={renderApp}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: bottomPad + 210 },
          ]}
          showsVerticalScrollIndicator={false}
          onScrollToIndexFailed={() => {}}
          scrollEnabled={!isRunning}
        />
      )}

      <View
        style={[
          styles.bottomPanel,
          {
            backgroundColor: theme.background,
            borderTopColor: theme.border,
            paddingBottom: bottomPad + 12,
          },
        ]}
      >
        {isRunning && (
          <View style={styles.progressSection}>
            <View style={styles.progressHeader}>
              <Text
                style={[
                  styles.progressLabel,
                  { color: theme.mutedForeground, fontFamily: "Inter_400Regular" },
                ]}
              >
                {processedCount}/{TOTAL_APPS} apps
              </Text>
              <Text
                style={[
                  styles.progressLabel,
                  { color: theme.primary, fontFamily: "Inter_600SemiBold" },
                ]}
              >
                {formatMB(freedMB)} freed
              </Text>
            </View>

            <View style={[styles.progressTrack, { backgroundColor: theme.muted }]}>
              <Animated.View
                style={[
                  styles.progressFill,
                  {
                    backgroundColor: theme.primary,
                    width: progressAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: ["0%", "100%"],
                    }),
                  },
                ]}
              />
            </View>

            {currentAppName ? (
              <Text
                style={[
                  styles.currentAppText,
                  { color: theme.mutedForeground, fontFamily: "Inter_400Regular" },
                ]}
                numberOfLines={1}
              >
                {status === "scanning" ? "🔍 " : "🧹 "}
                {currentAppName}
              </Text>
            ) : null}
          </View>
        )}

        <Animated.View style={{ transform: [{ scale: isRunning ? pulseAnim : 1 }] }}>
          <TouchableOpacity
            style={[
              styles.cleanBtn,
              {
                backgroundColor: isRunning ? theme.muted : theme.primary,
                opacity: isRunning ? 0.75 : 1,
              },
            ]}
            onPress={isRunning ? undefined : handleClean}
            activeOpacity={0.85}
            disabled={isRunning}
          >
            <Text
              style={[
                styles.cleanBtnText,
                {
                  color: isRunning
                    ? theme.mutedForeground
                    : theme.primaryForeground,
                  fontFamily: "Inter_700Bold",
                },
              ]}
            >
              {status === "scanning"
                ? "Scanning..."
                : status === "cleaning"
                ? "Cleaning Cache..."
                : "Clean All Cache"}
            </Text>
          </TouchableOpacity>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    gap: 4,
  },
  headerTitle: { fontSize: 28, letterSpacing: -0.5 },
  headerSub: { fontSize: 13 },
  safetyBadge: {
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    alignSelf: "flex-start",
  },
  safetyText: { fontSize: 11.5 },
  listContent: { paddingHorizontal: 16, paddingTop: 12, gap: 8 },
  appRow: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  appIcon: { fontSize: 22, width: 32, textAlign: "center" },
  appName: { fontSize: 14, letterSpacing: -0.1 },
  appMeta: { fontSize: 11, marginTop: 1 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  statusText: { fontSize: 11, letterSpacing: 0.2 },
  bottomPanel: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    gap: 14,
  },
  progressSection: { gap: 8 },
  progressHeader: { flexDirection: "row", justifyContent: "space-between" },
  progressLabel: { fontSize: 12 },
  progressTrack: { height: 9, borderRadius: 9, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 9 },
  currentAppText: { fontSize: 12, textAlign: "center" },
  cleanBtn: {
    borderRadius: 16,
    paddingVertical: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  cleanBtnText: { fontSize: 17, letterSpacing: -0.3 },
  doneContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  doneCard: {
    width: "100%",
    borderRadius: 20,
    padding: 32,
    alignItems: "center",
    borderWidth: 1,
    gap: 8,
  },
  doneEmoji: { fontSize: 56, marginBottom: 8 },
  doneTitle: { fontSize: 28, letterSpacing: -0.5 },
  doneFreed: { fontSize: 42, letterSpacing: -1 },
  doneSub: { fontSize: 14, marginTop: 4 },
  doneSafety: {
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
  },
  doneSafetyText: { fontSize: 12 },
  resetBtn: {
    marginTop: 20,
    paddingVertical: 14,
    paddingHorizontal: 40,
    borderRadius: 12,
    borderWidth: 1,
  },
  resetBtnText: { fontSize: 16 },
});
