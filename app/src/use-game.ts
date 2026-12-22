// What every game screen needs: the save game, the state now, and giving commands.
import { useMemo } from "react";

import { type GameView, giveCommand, HappeningKind, type SavedCommand, type SaveGame, viewAt } from "@/core/game";
import { useSave } from "@/save";
import { useNow } from "@/use-now";

/** Whether there is news the player has not read. */
export function hasNews(save: SaveGame, view: GameView): boolean {
  // An open question has its own card.
  return view.history.some((h) =>
    h.atEt > save.reportSeenEt && h.kind !== HappeningKind.Started && h.kind !== HappeningKind.EventRaised);
}

export function useGame() {
  const [save, setSave] = useSave();
  const now = useNow(5_000);
  const result = useMemo(() => (save ? viewAt(save, now) : undefined), [save, now]);

  const command = (c: SavedCommand) => {
    if (!save) throw new Error("command without a game");
    const r = giveCommand(save, c, new Date());
    if (r.ok) {
      // The player's own commands are no news, but they must not swallow unread news either.
      const at = r.save.entries.at(-1)!.atEt;
      const unread = result?.ok && hasNews(save, result.view);
      setSave(unread ? r.save : { ...r.save, reportSeenEt: Math.max(save.reportSeenEt, at) });
    }
    return r;
  };
  return { save, setSave, now, result, command };
}
