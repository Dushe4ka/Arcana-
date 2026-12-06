import { Image as RNImage } from "react-native";
import type * as ExpoImage from "expo-image";

/** Pictures of the stage (sprites first of all) go through `expo-image` when the installed
 * build has it. React Native's own Image on iOS keeps a decoded picture in memory only up
 * to 2 MB (`RCTImageCache.mm`); a sprite decodes to ~10 MB, so it was re-read and decoded
 * every time a character appeared, and showed up well after their line. `expo-image`
 * prefetches straight into its memory cache and decodes at the size it is drawn.
 *
 * `expo-image` is a native module, loaded defensively like `expo-audio` (see lib/audio.ts):
 * an over-the-air update must not crash a build made before it was added - such a build
 * keeps React Native's Image. */

type ExpoImageModule = typeof ExpoImage;

let expoImageModule: ExpoImageModule | null | undefined;

export function loadExpoImage(): ExpoImageModule | null {
  if (expoImageModule !== undefined) return expoImageModule;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- must not be a static import, see the file comment
    expoImageModule = require("expo-image") as ExpoImageModule;
  } catch {
    expoImageModule = null;
  }
  return expoImageModule;
}

/** Downloads a picture. With `expo-image` it is also kept decoded in memory
 * (`"memory-disk"`), so the line that shows it draws it at once; `"disk"` only saves the
 * file - for pictures further ahead, so a whole chapter does not sit decoded in memory. */
export function prefetchImage(url: string, cache: "memory-disk" | "disk" = "memory-disk"): Promise<unknown> {
  const expo = loadExpoImage();
  return expo ? expo.Image.prefetch(url, cache) : RNImage.prefetch(url);
}
