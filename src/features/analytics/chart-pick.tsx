/**
 * FILE PURPOSE
 * ------------
 * "Tap a day to read it" for the two Analytics line graphs (SPEC-UI-UX.md §6.10, CR-31): `usePick` keeps the picked day,
 * `PickLayer` sits over a graph, turns a touch (or a drag along it) into the nearest day, and draws the thin marker line
 * and dot. Used by `DailyChart`.
 *
 * HOW IT BEHAVES
 * --------------
 * - A touch picks the nearest day; dragging scrubs; the pick stays after the finger lifts.
 * - Tapping the day that is already picked (without dragging) clears it.
 * - The responder lets a vertical swipe go to the page's ScrollView (`onResponderTerminationRequest`), so the graph never
 *   traps scrolling.
 * - A pick belongs to the series it was made on: when the period or the days drawn change, it is simply not valid any more.
 */

import { useRef, useState, type ReactNode } from 'react';
import { type GestureResponderEvent, StyleSheet, View } from 'react-native';

import { Colors } from '@/constants/theme';

export type Pick = {
  index: number | null;
  set: (index: number | null) => void;
};

/** The picked day's index for the series identified by `key`; `null` once the key changes. */
export function usePick(key: string): Pick {
  const [state, setState] = useState<{ key: string; index: number | null }>({
    key,
    index: null,
  });
  return {
    index: state.key === key ? state.index : null,
    set: (index) => setState({ key, index }),
  };
}

/** Index of the day whose x position is nearest `x` (0 … count − 1). */
export function nearestIndex(x: number, width: number, count: number): number {
  if (count <= 1 || width <= 0) return 0;
  return Math.min(count - 1, Math.max(0, Math.round((x / width) * (count - 1))));
}

export type PickLayerProps = {
  width: number;
  height: number;
  count: number;
  pick: Pick;
  /** Where the picked day's point is, in this layer's own pixels. */
  point: { x: number; y: number } | null;
  label: string;
  testID?: string;
  children: ReactNode;
};

const DOT = 12;

export function PickLayer({ width, height, count, pick, point, label, testID, children }: PickLayerProps) {
  const gesture = useRef({ index: 0, wasPicked: false, moved: false });

  const onGrant = (e: GestureResponderEvent) => {
    const index = nearestIndex(e.nativeEvent.locationX, width, count);
    gesture.current = { index, wasPicked: pick.index === index, moved: false };
    pick.set(index);
  };
  const onMove = (e: GestureResponderEvent) => {
    const index = nearestIndex(e.nativeEvent.locationX, width, count);
    if (index === gesture.current.index) return;
    gesture.current.index = index;
    gesture.current.moved = true;
    pick.set(index);
  };
  const onRelease = () => {
    if (gesture.current.wasPicked && !gesture.current.moved) pick.set(null);
  };

  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={label}
      style={{ width, height }}
      onStartShouldSetResponder={() => true}
      onResponderTerminationRequest={() => true}
      onResponderGrant={onGrant}
      onResponderMove={onMove}
      onResponderRelease={onRelease}
    >
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {children}
      </View>
      {point ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <View testID="pick-marker" style={[styles.line, { left: point.x }]} />
          <View style={[styles.dot, { left: point.x - DOT / 2, top: point.y - DOT / 2 }]} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    marginLeft: -0.5,
    backgroundColor: Colors.dark.text3,
  },
  dot: {
    position: 'absolute',
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    backgroundColor: Colors.dark.text,
    borderWidth: 3,
    borderColor: Colors.dark.surface,
  },
});
