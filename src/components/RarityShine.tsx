import React, { useEffect, useRef } from "react";
import { Animated, StyleSheet } from "react-native";

/** Brilho que varre o card do item (épico/lendário). Pai precisa de overflow hidden. */
export function RarityShine({ color, strong = false }: { color: string; strong?: boolean }) {
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(progress, { toValue: 1, duration: strong ? 1400 : 2000, useNativeDriver: true }),
        Animated.delay(strong ? 500 : 1400),
        Animated.timing(progress, { toValue: 0, duration: 0, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [progress, strong]);
  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [-120, 420] });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.shine,
        { backgroundColor: color, opacity: strong ? 0.22 : 0.13, transform: [{ translateX }, { rotate: "18deg" }] },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  shine: { position: "absolute", top: -40, bottom: -40, width: 46, left: 0 },
});
