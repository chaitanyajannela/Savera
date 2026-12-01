import { Audio, type AVPlaybackStatus } from "expo-av";
import { Pause, Play } from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { AnimatedWaveform } from "@/components/ui/AnimatedWaveform";
import { SaveraText } from "@/components/ui/SaveraText";
import { useSaveraTheme } from "@/theme";

interface VoiceAttachmentPlayerProps {
  uri: string;
  durationMs: number | null;
  inverted?: boolean;
}

function formatDuration(ms: number | null): string {
  const totalSec = Math.max(1, Math.round((ms ?? 1000) / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function VoiceAttachmentPlayer({
  uri,
  durationMs,
  inverted = false,
}: VoiceAttachmentPlayerProps) {
  const theme = useSaveraTheme();
  const soundRef = useRef<Audio.Sound | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [positionMs, setPositionMs] = useState(0);

  useEffect(() => {
    return () => {
      if (soundRef.current) {
        void soundRef.current.unloadAsync();
        soundRef.current = null;
      }
    };
  }, [uri]);

  const handleTogglePlay = async () => {
    try {
      if (soundRef.current) {
        if (isPlaying) {
          await soundRef.current.pauseAsync();
          setIsPlaying(false);
        } else {
          await soundRef.current.playAsync();
          setIsPlaying(true);
        }
        return;
      }

      const { sound } = await Audio.Sound.createAsync(
        { uri },
        { shouldPlay: true },
        (status: AVPlaybackStatus) => {
          if (!status.isLoaded) return;
          setPositionMs(status.positionMillis ?? 0);
          setIsPlaying(status.isPlaying);
          if (status.didJustFinish) {
            setIsPlaying(false);
            setPositionMs(0);
            void sound.setPositionAsync(0);
          }
        }
      );
      soundRef.current = sound;
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
    }
  };

  const fg = inverted ? "#FFFFFF" : theme.colors.textPrimary;
  const accentBg = inverted ? "rgba(255,255,255,0.22)" : theme.colors.primarySoft;
  const waveColor = inverted ? "#82E6C1" : theme.colors.primary;

  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => {
          void handleTogglePlay();
        }}
        style={[styles.playBtn, { backgroundColor: accentBg }]}
        accessibilityLabel={isPlaying ? "Pause voice note" : "Play voice note"}
      >
        {isPlaying ? <Pause size={16} color={fg} /> : <Play size={16} color={fg} />}
      </Pressable>

      <View style={styles.waveWrap}>
        <AnimatedWaveform active={isPlaying} barCount={10} height={20} color={waveColor} />
      </View>

      <SaveraText
        variant="meta"
        style={[styles.timer, { color: inverted ? "#EAE7FF" : theme.colors.textSecondary }]}
      >
        {isPlaying && positionMs > 0 ? formatDuration(positionMs) : formatDuration(durationMs)}
      </SaveraText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minWidth: 190,
    paddingVertical: 4,
  },
  playBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  waveWrap: {
    flex: 1,
  },
  timer: {
    fontVariant: ["tabular-nums"],
  },
});
