import { Image as RNImage, StyleSheet } from "react-native";

import { loadExpoImage } from "../../lib/stage-image";

/** A picture of the stage (sprite, background, CG) that fills its parent. Drawn by
 * `expo-image` when the build has it - the same cache `prefetchImage` fills, so a
 * prefetched picture appears at once - otherwise by React Native's Image. Animate the
 * parent view, not this one. */
export function StageImage({
  uri,
  fit,
  onLoad,
  onError,
}: {
  uri: string;
  fit: "cover" | "contain";
  onLoad?: () => void;
  onError?: () => void;
}) {
  const expo = loadExpoImage();
  if (expo) {
    const ExpoImage = expo.Image;
    return (
      <ExpoImage
        source={{ uri }}
        style={StyleSheet.absoluteFill}
        contentFit={fit}
        cachePolicy="memory-disk"
        transition={null}
        onLoad={onLoad}
        onError={onError}
      />
    );
  }
  return (
    <RNImage
      source={{ uri }}
      style={StyleSheet.absoluteFill}
      resizeMode={fit}
      onLoad={onLoad}
      onError={onError}
    />
  );
}
