// Native fallback until AP-07b brings a native picker: the same "YYYY-MM-DDTHH:mm" text.
import { useState } from "react";
import { TextInput } from "react-native";

import { fromLocalInput, toLocalInput } from "@/local-time";
import { colors } from "@/theme";

interface Props {
  value: Date;
  onChange: (d: Date) => void;
  testID?: string;
}

export function DateTimeField({ value, onChange, testID }: Props) {
  const [text, setText] = useState(toLocalInput(value));
  return (
    <TextInput
      testID={testID}
      value={text}
      onChangeText={(t) => {
        setText(t);
        const d = fromLocalInput(t);
        if (d !== undefined) onChange(d);
      }}
      placeholder="JJJJ-MM-TTTHH:MM"
      placeholderTextColor={colors.muted}
      style={{
        color: colors.text,
        borderColor: colors.cardBorder,
        borderWidth: 1,
        borderRadius: 10,
        padding: 10,
        fontSize: 16,
      }}
    />
  );
}
