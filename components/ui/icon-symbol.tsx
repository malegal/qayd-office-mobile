// Fallback for using MaterialIcons on Android and web.

import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { SymbolWeight, SymbolViewProps } from "expo-symbols";
import { ComponentProps } from "react";
import { OpaqueColorValue, type StyleProp, type TextStyle } from "react-native";

type IconMapping = Record<string, ComponentProps<typeof MaterialIcons>["name"]>;
type IconSymbolName = keyof typeof MAPPING;

const MAPPING = {
  "house.fill": "home",
  "briefcase.fill": "business-center",
  "calendar.badge.clock": "event",
  "checklist": "checklist",
  "wallet.pass.fill": "account-balance-wallet",
  "chart.bar.fill": "bar-chart",
  "person.crop.circle": "account-circle",
  "arrow.left": "arrow-back",
  "lock.fill": "lock",
  "eye.fill": "visibility",
  "eye.slash.fill": "visibility-off",
  "plus": "add",
  "plus.circle": "add-circle",
  "paperplane.fill": "send",
  "chevron.left.forwardslash.chevron.right": "code",
  "chevron.right": "chevron-right",
  "folder.fill": "folder",
  "folder.badge.plus": "create-new-folder",
  "bell.fill": "notifications",
  "building.columns.fill": "gavel",
  "camera.fill": "photo-camera",
  "photo": "image",
  "doc.text.fill": "description",
  "arrow.uturn.left": "undo",
  "xmark": "close",
  "clock.fill": "schedule",
  "checkmark.circle.fill": "check-circle",
  "calendar": "calendar-today",
  "list.bullet": "list",
  "square.and.arrow.up": "share",
  "chevron.left": "chevron-left",
  "chevron.down": "expand-more",
  "message.fill": "chat",
  "envelope.fill": "mail",
  "phone.fill": "phone",
  "note.text": "note-add",
  "magnifyingglass": "search",
  "arrow.clockwise": "refresh",
  "paperclip": "attach-file",
  "location.fill": "place",
} as const satisfies IconMapping;

export function IconSymbol({
  name,
  size = 24,
  color,
  style,
}: {
  name: IconSymbolName;
  size?: number;
  color: string | OpaqueColorValue;
  style?: StyleProp<TextStyle>;
  weight?: SymbolWeight;
}) {
  return <MaterialIcons color={color} size={size} name={MAPPING[name] as ComponentProps<typeof MaterialIcons>["name"]} style={style} />;
}
