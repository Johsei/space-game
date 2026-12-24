import { type Host, RoomHost } from "./core";
import { World } from "./world";

/**
 * One room of the combat simulator. Without players it stays as it is until the object goes to
 * sleep; then it is forgotten and starts afresh with the next player.
 */
export class Room extends World {
  protected override open(): Host {
    return RoomHost.open(crypto.getRandomValues(new Uint32Array(1))[0]);
  }

  protected override close(): boolean {
    return true;
  }
}
