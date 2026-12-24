// One flight with others on a page: it begins with `enter`, ends when the page is left, and comes
// back by itself when the phone or the network does.
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

import type { OnlineSession } from "./session";

export function useSession<S extends OnlineSession>(onLeave?: (s: S) => void) {
  const [session, setSession] = useState<S>();
  const [visible, setVisible] = useState(true);
  const [, redraw] = useState(0);
  const open = useRef<S>(undefined);
  const leaving = useRef(onLeave);
  leaving.current = onLeave;

  const quit = useCallback(() => {
    const s = open.current;
    open.current = undefined;
    if (s) {
      leaving.current?.(s);
      s.leave();
    }
    setSession(undefined);
  }, []);
  const enter = useCallback((s: S) => {
    open.current?.leave();
    s.onChange = () => redraw((n) => n + 1);
    open.current = s;
    setSession(s);
  }, []);

  // Tabs stay mounted when left: whoever goes elsewhere leaves the flight.
  useFocusEffect(useCallback(() => {
    setVisible(true);
    return () => {
      setVisible(false);
      quit();
    };
  }, [quit]));

  useEffect(() => {
    if (typeof window === "undefined") return;
    const wake = () => document.visibilityState === "visible" && open.current?.wake();
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, []);

  return { session, visible, enter, quit };
}
