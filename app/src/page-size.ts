import { useWindowDimensions } from "react-native";

/** How large the page is. On the web see `page-size.web.ts`. */
export function usePageSize(): { width: number; height: number } {
  const { width, height } = useWindowDimensions();
  return { width, height };
}
