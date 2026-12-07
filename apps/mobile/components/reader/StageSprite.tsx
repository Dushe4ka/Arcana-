import { useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet } from "react-native";

import type { StagedCharacterView } from "../../lib/types";
import { StageImage } from "./StageImage";

const useNativeDriver = true;
/** A character stepping onto the stage: quick enough to read as appearing with the line. */
const ENTER_MS = 120;
/** A new emotion over the previous one. */
const SWAP_MS = 160;
/** The beat's explicit slow fade. */
const FADE_IN_MS = 600;

/** One character on stage. Between beats the character stands perfectly still (an idle
 * "breathing" scale was removed at the owner's request); motion happens only when asked:
 *  - a one-shot entrance/reaction animation when the beat asks for one;
 *  - a short crossfade whenever the sprite image itself changes (new emotion or outfit),
 *    drawn over the previous picture so the character never disappears in between. */
export function StageSprite({
  staged,
  reduceMotion,
  speaking,
}: {
  staged: StagedCharacterView;
  reduceMotion: boolean;
  speaking: boolean;
}) {
  const target = staged.spriteUrl;
  // Opacity of the picture coming in; the one already on screen stays fully drawn under it.
  const incoming = useRef(new Animated.Value(0)).current;
  const offsetX = useRef(new Animated.Value(0)).current;
  const offsetY = useRef(new Animated.Value(0)).current;
  const lean = useRef(new Animated.Value(1)).current;
  // The picture fully on screen now. A new emotion is drawn over it and replaces it once
  // faded in: hiding the character until the new picture was ready made them vanish and
  // come back late on every change of expression.
  const [shownUrl, setShownUrl] = useState<string | null>(null);
  // Movement and fade wait for the picture: started at once, they ran their course while a
  // large sprite was still loading, and the character then popped in late with no fade.
  const [loadedUri, setLoadedUri] = useState<string | null>(null);
  const ready = loadedUri === target;
  const settled = shownUrl === target;

  // Replays whenever the image (new emotion/outfit) or the requested animation changes.
  useEffect(() => {
    const side = staged.position === "left" ? -1 : 1;
    const animation = reduceMotion ? "none" : (staged.animation ?? "none");
    offsetX.setValue(animation === "slide_in" ? side * 160 : 0);
    offsetY.setValue(0);
    lean.setValue(1);
    if (!settled) incoming.setValue(0);
    if (!ready) return;

    const parts: Animated.CompositeAnimation[] = [];
    if (!settled) {
      parts.push(
        Animated.timing(incoming, {
          toValue: 1,
          duration: reduceMotion ? 0 : animation === "fade_in" ? FADE_IN_MS : shownUrl ? SWAP_MS : ENTER_MS,
          useNativeDriver,
        }),
      );
    }
    if (animation === "slide_in") {
      parts.push(Animated.timing(offsetX, { toValue: 0, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver }));
    } else if (animation === "bounce") {
      parts.push(
        Animated.sequence([
          Animated.timing(offsetY, { toValue: -18, duration: 140, easing: Easing.out(Easing.quad), useNativeDriver }),
          Animated.timing(offsetY, { toValue: 0, duration: 220, easing: Easing.bounce, useNativeDriver }),
        ]),
      );
    } else if (animation === "shake") {
      parts.push(
        Animated.sequence(
          [10, -10, 7, -7, 3, 0].map((x) => Animated.timing(offsetX, { toValue: x, duration: 55, useNativeDriver })),
        ),
      );
    } else if (animation === "nod") {
      parts.push(
        Animated.sequence([
          Animated.timing(offsetY, { toValue: 10, duration: 160, useNativeDriver }),
          Animated.timing(offsetY, { toValue: 0, duration: 220, useNativeDriver }),
        ]),
      );
    } else if (animation === "lean_in") {
      parts.push(Animated.timing(lean, { toValue: 1.05, duration: 500, easing: Easing.out(Easing.cubic), useNativeDriver }));
    }
    const running = Animated.parallel(parts);
    running.start(({ finished }) => {
      if (finished && !settled) setShownUrl(target);
    });
    return () => running.stop();
    // `shownUrl`/`settled` only pick the fade's length and whether to run it; a change of
    // them alone (the fade just finished) must not replay the beat's movement.
  }, [target, staged.animation, staged.position, reduceMotion, ready]);

  if (!target) return null;

  // Keyed by address, so the incoming picture keeps its loaded image when it becomes the
  // one on screen.
  const layers = settled || !shownUrl ? [target] : [shownUrl, target];

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.sprite,
        staged.position === "left" && styles.left,
        staged.position === "center" && styles.center,
        staged.position === "right" && styles.right,
        {
          // A character who is not the one speaking steps back visually.
          opacity: speaking ? 1 : 0.82,
          transform: [
            { translateX: offsetX },
            { translateY: offsetY },
            { scale: lean },
          ],
        },
      ]}
    >
      {layers.map((url) => (
        <Animated.View
          key={url}
          style={[StyleSheet.absoluteFill, { opacity: url === target && !settled ? incoming : 1 }]}
        >
          <StageImage
            uri={url}
            fit="contain"
            onLoad={url === target ? () => setLoadedUri(url) : undefined}
            // A broken picture must not keep the character hidden for good.
            onError={url === target ? () => setLoadedUri(url) : undefined}
          />
        </Animated.View>
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // Scaled by the sprite's own 2000x4600 canvas aspect ratio, at 90% of the stage height.
  sprite: { position: "absolute", bottom: 0, height: "90%", aspectRatio: 2000 / 4600 },
  left: { left: "-8%" },
  center: { alignSelf: "center" },
  right: { right: "-8%" },
});
