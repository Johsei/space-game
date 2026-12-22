// Line icons of the tab bar, drawn here so the app needs no icon font.
import { Circle, Path, Svg } from "react-native-svg";

export type IconName = "bridge" | "map" | "log" | "ship";

export function Icon({ name, color, size = 24 }: { name: IconName; color: string; size?: number }) {
  const line = { stroke: color, strokeWidth: 1.8, fill: "none", strokeLinecap: "round", strokeLinejoin: "round" } as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === "bridge" && (
        <>
          <Circle cx={12} cy={12} r={9} {...line} />
          <Path d="M12 7v5l3.5 2" {...line} />
        </>
      )}
      {name === "map" && (
        <>
          <Circle cx={12} cy={12} r={3} {...line} />
          <Path d="M21.5 7.5C23 11 18.5 15.8 12.6 18 6.700 20.100 2.500 19.800 2.300 16.500 2.100 13.200 6 9 11.400 7 16.500 5.100 20.500 5 21.500 7.500Z" {...line} />
        </>
      )}
      {name === "log" && <Path d="M6 3.500h12v17H6zM9 8h6M9 12h6M9 16h3.500" {...line} />}
      {name === "ship" && <Path d="M12 2.500c3 2.700 4 6 4 9.500v5H8v-5c0-3.500 1-6.800 4-9.500ZM8 12l-3.500 4v3.500L8 17M16 12l3.500 4v3.500L16 17M10.500 20.500h3" {...line} />}
    </Svg>
  );
}
