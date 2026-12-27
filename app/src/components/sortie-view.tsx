// Fallback outside the browser: the flight runs in the web version only.
import { StyleSheet, Text, View } from "react-native";

import type { CombatEvent } from "@/core/combat";
import type { Flight } from "@/flight/flight";
import type { Profile } from "@/probe3d/profile";
import type { QualityKey } from "@/probe3d/quality";
import type { ScopeSpot } from "@/probe3d/scope";
import type { CameraKey, Cover, SortieRenderer } from "@/probe3d/sortie";
import type { Inset, LightKey } from "@/probe3d/stage";
import { colors, space } from "@/theme";

export interface SortieViewProps {
  session: Flight;
  quality: QualityKey;
  /** Every pixel of the screen is drawn. */
  full?: boolean;
  /** How this device draws best, once that is known. */
  profile?: Profile;
  light: LightKey;
  camera: CameraKey;
  /** From outside: the camera stays as it is while the ship turns. */
  free: boolean;
  /** The map covers the picture: the flight goes on, but nothing of it is drawn. */
  map: boolean;
  /** Where the hologram map stands; undefined = off. */
  scope: ScopeSpot | undefined;
  /** Where the picture of the camera at the bow lies; undefined = none. */
  bow?: Inset;
  /** What a card hides at the right and at the bottom, px: the docked ship is shown beside it. */
  cover: Cover | undefined;
  onLook: (moved: boolean) => void;
  /** The hologram on the bridge was tapped, or a finger rests on it. */
  onScope: (long: boolean) => void;
  onFrame: (events: readonly CombatEvent[]) => void;
  onReady: (renderer: SortieRenderer) => void;
  onProblem: (text: string, fatal: boolean) => void;
  /** This level is too much for the device. */
  onStrain: (hopeless: boolean) => void;
  /** The graphics chip has dropped the picture; answers whether a new one is on its way. */
  onLost: () => boolean;
}

export function SortieView(_props: SortieViewProps) {
  return (
    <View style={styles.box}>
      <Text style={styles.text}>Den Flug gibt es nur im Browser.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, alignItems: "center", justifyContent: "center", padding: space.xl },
  text: { color: colors.muted, textAlign: "center" },
});
