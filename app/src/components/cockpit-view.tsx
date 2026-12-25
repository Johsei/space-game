// Outside the browser there is no 3D cockpit yet (AP-07b).
import { Text, View } from "react-native";

import type { CockpitData } from "@/cockpit/model";
import type { SaveGame } from "@/core/game";
import type { CockpitRenderer, LookKey } from "@/probe3d/cockpit";
import type { QualityKey } from "@/probe3d/quality";
import type { StageInfo } from "@/probe3d/stage";
import { text } from "@/text-styles";

export interface CockpitViewProps {
  save: SaveGame;
  data: CockpitData;
  dimmed: boolean;
  quality: QualityKey;
  /** Every pixel of the screen is drawn. */
  full?: boolean;
  /** Moment to show: now, or later in a preview of the voyage. */
  et: () => number;
  onAct: (action: string) => void;
  onLook: (key: LookKey | undefined) => void;
  onReady: (r: CockpitRenderer) => void;
  onInfo: (i: StageInfo) => void;
  onProblem: (text: string, fatal: boolean) => void;
  /** This level is too much for the device. */
  onStrain: (hopeless: boolean) => void;
  /** The graphics chip has dropped the picture; answers whether a new one is on its way. */
  onLost: () => boolean;
}

export function CockpitView(_: CockpitViewProps) {
  return <View><Text style={text.body}>Das Cockpit gibt es vorerst nur im Browser.</Text></View>;
}
