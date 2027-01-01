// The bodies of everybody around a player on foot, as the core works them out (AP-88, sim::limbs). Here they are only kept
// by name; people/rig.ts puts them on.
import { bodyRow, type GunShot, Troupe } from "@/core/sortie";

export interface BodyNow {
  /** Where the face looks, rad. */
  face: number;
  /** Nobody is at home. */
  limp: boolean;
  /** How often a foot has come down so far. */
  steps: number;
  /** x, y, z of every joint from where the person is, m: to the left of the face, up, ahead. */
  joints: readonly number[];
}

/** One name for a person in the core's two lists. */
export const bodyKey = (player: boolean, id: number): string => `${player ? "ship" : "folk"} ${id}`;

export class Bodies {
  private readonly troupe = new Troupe();
  private readonly men = new Map<string, boolean>();
  private now = new Map<string, BodyNow>();

  /** Goes on: `follow` asks the core. */
  step(shots: readonly GunShot[], follow: (troupe: Troupe) => readonly number[]): void {
    for (const s of shots) if (s.victim !== undefined) this.troupe.shot(s.victimPlayer, s.victim, s.start, s.end);
    const all = follow(this.troupe);
    const row = bodyRow();
    this.now = new Map();
    for (let i = 0; i < all.length; i += row) {
      this.now.set(bodyKey(all[i] === 1, all[i + 1]), { face: all[i + 2], limp: all[i + 3] === 1, steps: all[i + 4], joints: all.slice(i + 5, i + row) });
    }
  }

  /** Nothing for those who sit or ride. */
  of(player: boolean, id: number): BodyNow | undefined {
    return this.now.get(bodyKey(player, id));
  }

  /** Says how somebody is built, who looks so in the picture. */
  build(player: boolean, id: number, man: boolean): void {
    const key = bodyKey(player, id);
    if (this.men.get(key) === man) return;
    this.men.set(key, man);
    this.troupe.build(player, id, man);
  }
}
