import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet, View } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { Text } from 'react-native-paper';
import { common } from '@/i18n/common';
import { colors } from '@/theme/colors';

/** The whole opening animation, from the phone's still picture to the app. */
const DURATION_MS = 700;
/** The phone needs this long to take its own picture away. Both look the same, so nobody sees it. */
const HANDOVER_MS = 180;
/** Must match `imageWidth` of expo-splash-screen in app.json, so the picture does not jump. */
const LOGO_SIZE = 140;
/** Opens the app anyway if the picture never reports that it is ready. */
const GIVE_UP_MS = 1500;

/**
 * Phones can show only a still picture while an app starts. This draws the same picture in the
 * same place, takes over from it, and then plays the animation above the app that is loading.
 */
export default function SplashAnimation() {
  const [progress] = useState(() => new Animated.Value(0));
  const [calm, setCalm] = useState(false);
  const [finished, setFinished] = useState(false);
  const started = useRef(false);

  const start = useCallback(async () => {
    if (started.current) return;
    started.current = true;
    setCalm(await AccessibilityInfo.isReduceMotionEnabled().catch(() => false));
    SplashScreen.hide();
    requestAnimationFrame(() => {
      Animated.timing(progress, {
        toValue: 1,
        delay: HANDOVER_MS,
        duration: DURATION_MS,
        easing: Easing.linear,
        useNativeDriver: true,
      }).start(() => setFinished(true));
    });
  }, [progress]);

  useEffect(() => {
    const timer = setTimeout(start, GIVE_UP_MS);
    return () => clearTimeout(timer);
  }, [start]);

  if (finished) return null;

  const between = (inputRange: number[], outputRange: number[]) =>
    progress.interpolate({ inputRange, outputRange, extrapolate: 'clamp' });

  return (
    <Animated.View
      style={[styles.cover, { opacity: between([0.72, 1], [1, 0]) }]}
      pointerEvents="none"
      aria-hidden
      importantForAccessibility="no-hide-descendants"
    >
      <StatusBar style="light" />
      {calm ? null : (
        <Animated.View
          style={[
            styles.ring,
            { opacity: between([0, 0.08, 0.6], [0, 0.8, 0]), transform: [{ scale: between([0, 0.6], [0.8, 2]) }] },
          ]}
        />
      )}
      <Animated.View
        style={calm ? null : { transform: [{ scale: between([0, 0.2, 0.42, 0.72, 1], [1, 1.12, 1, 1, 1.15]) }] }}
      >
        <Image
          source={require('../../assets/splash-icon.png')}
          style={styles.logo}
          fadeDuration={0}
          onLoadEnd={start}
        />
      </Animated.View>
      <View style={styles.names}>
        <Animated.View
          style={{
            opacity: between([0.12, 0.42], [0, 1]),
            transform: calm ? [] : [{ translateY: between([0.12, 0.42], [14, 0]) }],
          }}
        >
          <Text variant="headlineMedium" style={styles.name}>
            {common.bn.appName}
          </Text>
          <Text variant="titleMedium" style={styles.nameLatin}>
            {common.en.appName}
          </Text>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  cover: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.midnight,
  },
  logo: { width: LOGO_SIZE, height: LOGO_SIZE },
  ring: {
    position: 'absolute',
    width: LOGO_SIZE,
    height: LOGO_SIZE,
    borderRadius: LOGO_SIZE / 2,
    borderWidth: 3,
    borderColor: colors.aqua,
  },
  // Placed from the middle of the screen, so the picture above stays exactly in the centre.
  names: { position: 'absolute', top: '50%', left: 0, right: 0, paddingTop: LOGO_SIZE / 2 + 24 },
  name: { color: colors.surface, textAlign: 'center', fontWeight: '700' },
  nameLatin: { color: colors.aqua, textAlign: 'center' },
});
