import { COURAGE } from "../brain/player-directive";
import { RELATIONSHIP_CHARACTER } from "../brain/relational-positioning";
import { LOCOMOTION_CHARACTER } from "../brain/spatial-locomotion";
import { THREAT_CHARACTER } from "../world/shared-pressure";
import type { ActorId, WorldSnapshot } from "../world/types";

/**
 * Jaskinia is the Owner's home for his games. When it plays this scene in one of its windows, the numbers
 * below become its sliders, with steps, Ctrl+Z, a link and an agent's hand, and the companion changes while
 * he walks: his brain reads them at every decision. Names are in the Owner's language, for an artist's eye.
 *
 * Anywhere else this file does nothing and loads nothing. Research surfaces (owner=1, teammate=1, a1debug=1
 * and the rest, all switched on with a flag set to 1) stay exactly as they were recorded.
 */
const JASKINIA = "https://jaskinia.jozzpoly.workers.dev/jaskinia/jk.js";

interface Knob { nazwa: string; od: number; do: number; jedn?: string }

const KNOBS: Readonly<Record<string, Readonly<Record<string, Knob>>>> = {
  place: {
    distance: { nazwa: "Jak blisko się trzyma", od: 0, do: 8, jedn: "m" },
    frontPenalty: { nazwa: "Z tyłu; na minusie prowadzi", od: -6, do: 6 },
    stubbornness: { nazwa: "Upiera się przy swojej stronie", od: 0, do: 6 },
    travelCost: { nazwa: "Nie chce mu się chodzić", od: 0, do: 4 },
    thinkSeconds: { nazwa: "Co ile na Ciebie zerka", od: 0.02, do: 6, jedn: "s" }
  },
  walk: {
    hurry: { nazwa: "Jak się spieszy", od: 0.1, do: 2 },
    calm: { nazwa: "Spokój; na minusie go nosi", od: -8, do: 8 },
    startSeconds: { nazwa: "Jak długo się rozpędza", od: 0.02, do: 6, jedn: "s" },
    stopSeconds: { nazwa: "Poślizg, zanim stanie", od: 0.02, do: 6, jedn: "s" },
    softSeconds: { nazwa: "Kołysze się jak na łódce", od: 0.01, do: 4, jedn: "s" }
  },
  speed: {
    companion: { nazwa: "Jak szybko biega", od: 0.3, do: 12, jedn: "m/s" },
    player: { nazwa: "Jak szybko biegasz Ty", od: 0.3, do: 12, jedn: "m/s" }
  },
  courage: {
    atWill: { nazwa: "Gdy ma wolną rękę (F1)", od: 0, do: 15, jedn: "m" },
    follow: { nazwa: "Gdy idzie za Tobą (F2)", od: 0, do: 15, jedn: "m" },
    hold: { nazwa: "Gdy pilnuje miejsca (F3)", od: 0, do: 15, jedn: "m" }
  },
  threat: {
    speed: { nazwa: "Jak szybko nadciąga", od: 0.2, do: 8, jedn: "m/s" },
    peaceSeconds: { nazwa: "Przerwa przed następnym", od: 0, do: 30, jedn: "s" },
    stopRadius: { nazwa: "Z jak daleka je zatrzymuje", od: 0.3, do: 6, jedn: "m" },
    holdSeconds: { nazwa: "Jak długo musi je trzymać", od: 0.05, do: 8, jedn: "s" }
  }
};

const GROUPS: Readonly<Record<string, string>> = {
  place: "Jego miejsce przy Tobie",
  walk: "Jak się rusza",
  speed: "Prędkość",
  courage: "Odwaga: jak daleko pójdzie",
  threat: "Zagrożenie (scena Open)"
};

export interface JaskiniaScene {
  bodySpeed(actorId: ActorId): number;
  setBodySpeed(actorId: ActorId, speed: number): void;
  snapshot(): WorldSnapshot | null;
  restart(): void;
  /** N and T stop being the scene's own keys. */
  releaseKeys(): void;
}

declare global {
  interface Window {
    jk?: { podepnij(numbers: () => unknown, options: Record<string, unknown>): Promise<unknown> };
  }
}

type Numbers = Record<string, Record<string, number>>;

/**
 * The numbers as Jaskinia holds them. Whatever arrives from a slider, a link or an agent ends inside its range,
 * so a zero speed or a stray word cannot fail-stop the simulation.
 */
export function companionNumbers(scene: JaskiniaScene): Numbers {
  const owners: Numbers = {
    place: RELATIONSHIP_CHARACTER,
    walk: LOCOMOTION_CHARACTER,
    speed: {
      get companion() { return LOCOMOTION_CHARACTER.maxSpeed; },
      set companion(speed) {
        LOCOMOTION_CHARACTER.maxSpeed = speed;
        scene.setBodySpeed("companion", speed);
      },
      get player() { return scene.bodySpeed("player"); },
      set player(speed) { scene.setBodySpeed("player", speed); }
    },
    courage: COURAGE,
    threat: THREAT_CHARACTER
  };

  const numbers: Numbers = {};
  for (const [group, knobs] of Object.entries(KNOBS)) {
    const owner = owners[group]!;
    const held = numbers[group] = {} as Record<string, number>;
    for (const [field, knob] of Object.entries(knobs)) {
      Object.defineProperty(held, field, {
        enumerable: true,
        get: () => owner[field],
        set: (value: unknown) => {
          if (typeof value === "number" && Number.isFinite(value)) {
            owner[field] = Math.min(knob.do, Math.max(knob.od, value));
          }
        }
      });
    }
  }
  return numbers;
}

export function connectJaskinia(scene: JaskiniaScene): void {
  const research = [...new URLSearchParams(window.location.search).values()].includes("1");
  if (window.parent === window || research) return;

  const numbers = companionNumbers(scene);
  const opis: Record<string, Partial<Knob>> = {};
  for (const [group, knobs] of Object.entries(KNOBS)) {
    opis[group] = { nazwa: GROUPS[group] };
    for (const [field, knob] of Object.entries(knobs)) opis[`${group}.${field}`] = knob;
  }

  // The fault sentinel fail-stops the lab on any unhandled rejection, so a home that does not answer has to end here.
  import(/* @vite-ignore */ JASKINIA).then(() => window.jk?.podepnij(() => numbers, {
    nazwa: "Towarzysz",
    format: "towarzysz/1",
    opis,
    sygnaly: () => {
      const actors = scene.snapshot()?.actors;
      const player = actors?.find((entry) => entry.id === "player")?.position;
      const companion = actors?.find((entry) => entry.id === "companion")?.position;
      return player && companion
        ? { "jak daleko od Ciebie, m": Math.round(Math.hypot(player.x - companion.x, player.y - companion.y) * 100) / 100 }
        : null;
    },
    odNowa: () => scene.restart()
  })).then((work) => {
    // Over every game there N opens the sliders and T a shelf. Here N would quietly switch to DIRECT, where three of the
    // five sliders under "Jak się rusza" do nothing. So once the home has answered it gets both keys; the buttons stay.
    if (work) scene.releaseKeys();
  }).catch(() => {});
}
