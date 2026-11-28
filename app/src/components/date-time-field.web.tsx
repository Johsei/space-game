// Web: the browser's own date and time picker (on the iPhone the iOS wheel).
import { fromLocalInput, toLocalInput } from "@/local-time";
import { colors } from "@/theme";

interface Props {
  value: Date;
  onChange: (d: Date) => void;
  testID?: string;
}

export function DateTimeField({ value, onChange, testID }: Props) {
  return (
    <input
      type="datetime-local"
      data-testid={testID}
      aria-label="Ankunft"
      value={toLocalInput(value)}
      onChange={(e) => {
        const d = fromLocalInput(e.currentTarget.value);
        if (d !== undefined) onChange(d);
      }}
      style={{
        background: colors.background,
        color: colors.text,
        colorScheme: "dark",
        border: `1px solid ${colors.cardBorder}`,
        borderRadius: 10,
        padding: "10px 12px",
        fontSize: 16, // 16 px keeps iOS Safari from zooming in
        fontFamily: "inherit",
        width: "100%",
        boxSizing: "border-box",
      }}
    />
  );
}
