import { afterEach, describe, expect, it } from "vitest";
import { S4_DEFAULT_MOTION_CONTINUITY } from "../brain/motion-continuity";
import {
  FOLLOW_AUTONOMY_RADIUS,
  HOLD_AUTONOMY_RADIUS,
  arbitrateCompanionAction
} from "../brain/player-directive";
import {
  RelationalPositioningBrain,
  S1_HYSTERESIS_MARGIN,
  S1_PREFERRED_RADIUS,
  S1_TACTICAL_INTERVAL_TICKS
} from "../brain/relational-positioning";
import { S3_EXPERIMENT_MAX_SPEED } from "../brain/spatial-locomotion";
import type { ActorId } from "../world/types";
import { LabWorld } from "../world/world";
import { companionNumbers } from "./jaskinia-knobs";

const speeds: Record<ActorId, number> = { player: 3, companion: 3 };
const numbers = companionNumbers({
  bodySpeed: (actorId) => speeds[actorId],
  setBodySpeed: (actorId, speed) => { speeds[actorId] = speed; },
  snapshot: () => null,
  restart: () => {},
  releaseKeys: () => {}
});
const researched = JSON.parse(JSON.stringify(numbers)) as typeof numbers;

function put(values: typeof numbers): void {
  for (const [group, held] of Object.entries(values)) Object.assign(numbers[group]!, held);
}

describe("companion numbers for a Jaskinia window", () => {
  afterEach(() => put(researched));

  it("starts from the researched constants", () => {
    const { place, walk, speed, courage } = numbers;
    expect(place!.distance).toBe(S1_PREFERRED_RADIUS);
    expect(place!.stubbornness).toBe(S1_HYSTERESIS_MARGIN);
    expect(Math.round(place!.thinkSeconds! * 60)).toBe(S1_TACTICAL_INTERVAL_TICKS);
    expect(speed).toEqual({ companion: S3_EXPERIMENT_MAX_SPEED, player: 3 });
    expect(speed!.companion! / walk!.startSeconds!).toBe(S4_DEFAULT_MOTION_CONTINUITY.maxAcceleration);
    expect(speed!.companion! / walk!.stopSeconds!).toBe(S4_DEFAULT_MOTION_CONTINUITY.maxBrakingAcceleration);
    expect(S4_DEFAULT_MOTION_CONTINUITY.maxAcceleration / walk!.softSeconds!).toBe(S4_DEFAULT_MOTION_CONTINUITY.maxJerk);
    expect(courage).toEqual({ atWill: 15, follow: FOLLOW_AUTONOMY_RADIUS, hold: HOLD_AUTONOMY_RADIUS });
  });

  it("holds every researched value inside its slider, so opening the window changes nothing", () => {
    put(researched);
    expect(numbers).toEqual(researched);
  });

  it("keeps whatever a link or an agent sends inside the range", () => {
    for (const held of Object.values(numbers)) {
      for (const field of Object.keys(held)) {
        const before = held[field];
        for (const word of ["fast", null, Number.NaN, Number.POSITIVE_INFINITY]) {
          held[field] = word as number;
          expect(held[field]).toBe(before);
        }
      }
    }
    numbers.speed!.companion = 0;
    expect(speeds.companion).toBeGreaterThan(0);
    numbers.place!.distance = 1_000;
    expect(numbers.place!.distance).toBe(8);
  });

  it("moves his place to the turned distance at his next thought", async () => {
    const world = await LabWorld.create("open");
    const brain = new RelationalPositioningBrain();
    const player = world.snapshot().actors.find((entry) => entry.id === "player")!.position;
    const away = () => {
      const target = brain.decision(world.snapshot()).target;
      return Math.hypot(target.x - player.x, target.y - player.y);
    };
    expect(away()).toBeCloseTo(S1_PREFERRED_RADIUS, 9);
    numbers.place!.distance = 2.5;
    for (let tick = 0; tick < S1_TACTICAL_INTERVAL_TICKS; tick += 1) world.step([]);
    expect(away()).toBeCloseTo(2.5, 9);
    world.dispose();
  });

  it("lets a less brave companion wait at the player's side until the threat comes closer", () => {
    const meet = (x: number) => arbitrateCompanionAction({
      directive: { kind: "AT_WILL", issuedTick: 0, holdAnchor: null },
      autonomousProposal: { kind: "RESPOND_TO_THREAT", objectiveKey: "threat", target: { x, y: 4 }, reason: "" },
      relationshipTarget: { x: 4, y: 4 },
      playerPosition: { x: 3, y: 4 }
    });
    expect(meet(9).selectedKind).toBe("RESPOND_TO_THREAT");
    numbers.courage!.atWill = 2;
    expect(meet(9)).toMatchObject({ selectedKind: "REGROUP", compatibility: "BLOCKED", constraintDistance: 6, constraintLimit: 2 });
    expect(meet(4.5).selectedKind).toBe("RESPOND_TO_THREAT");
  });

  it("changes the real body's top speed in a running World and refuses an impossible one", async () => {
    const world = await LabWorld.create("open");
    world.setActorSpeed("player", 6);
    const player = world.step([{ actorId: "player", move: { x: 1, y: 0 } }]).actors.find((entry) => entry.id === "player")!;
    expect(player.requestedVelocity.x).toBe(6);
    expect(player.actualVelocity.x).toBeCloseTo(6, 3);
    expect(world.actorMovementCapability("player").maxSpeed).toBe(6);
    expect(world.actorMovementCapability("companion").maxSpeed).toBe(3);
    expect(() => world.setActorSpeed("player", 0)).toThrow(/positive finite/);
    expect(world.actorMovementCapability("player").maxSpeed).toBe(6);
    world.dispose();
  });
});
