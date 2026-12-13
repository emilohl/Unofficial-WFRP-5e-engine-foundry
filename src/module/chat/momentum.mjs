/**
 * Momentum (p168) can change on actors the clicking user does not own (the other side of an
 * opposed Test). Owners update directly; otherwise the active GM applies it via the system socket.
 */
import { SYSTEM_ID } from "../config.mjs";

export const SOCKET = `system.${SYSTEM_ID}`;

export function registerMomentumSocket() {
  game.socket.on(SOCKET, async (msg) => {
    if (!game.user.isActiveGM || msg.type !== "momentum") return;
    const actor = await fromUuid(msg.actorUuid);
    if (actor && actor.system.momentum !== msg.value) await actor.update({ "system.momentum": msg.value });
  });
}

export async function setMomentum(actor, value) {
  if (!actor || actor.system.momentum === value) return;
  if (actor.isOwner) return actor.update({ "system.momentum": value });
  game.socket.emit(SOCKET, { type: "momentum", actorUuid: actor.uuid, value });
}
