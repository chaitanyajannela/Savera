import React, { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { useSaveraTheme } from "@/theme";

interface AnimatedWaveformProps {
  active?: boolean;
  barCount?: number;
  height?: number;
  color?: string;
}

function WaveBar({
  index,
  active,
  maxHeight,
  color,
}: {
  index: number;
  active: boolean;
  maxHeight: number;
  color: string;
}) {
  const progress = useSharedValue(0.28);

  useEffect(() => {
    if (!active) {
      progress.value = withTiming(0.24, { duration: 240 });
      return;
    }
    const min = 0.24;
    const peak = index % 2 === 0 ? 0.96 : 0.74;
    progress.value = withDelay(
      index * 95,
      withRepeat(
        withSequence(
          withTiming(peak, { duration: 420 + (index % 3) * 110, easing: Easing.inOut(Easing.ease) }),
          withTiming(min, { duration: 420 + (index % 3) * 110, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        false
      )
    );
  }, [active, index, progress]);

  const animatedStyle = useAnimatedStyle(() => ({
    height: Math.max(4, progress.value * maxHeight),
  }));

  return (
    <Animated.View
      style={[
        styles.bar,
        { backgroundColor: color },
        animatedStyle,
      ]}
    />
  );
}

export function AnimatedWaveform({
  active = true,
  barCount = 7,
  height = 24,
  color,
}: AnimatedWaveformProps) {
  const theme = useSaveraTheme();

  return (
    <View style={[styles.container, { height }]}>
      {Array.from({ length: barCount }).map((_, idx) => {
        const barColor =
          color ??
          (idx % 3 === 0
            ? theme.colors.mint
            : idx % 3 === 1
            ? theme.colors.lavender
            : theme.colors.primary);
        return (
          <WaveBar
            key={idx}
            index={idx}
            active={active}
            maxHeight={height}
            color={barColor}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  bar: {
    width: 3,
    borderRadius: 99,
  },
});
