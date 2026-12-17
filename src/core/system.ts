import type { Color, Material, Object3D, PerspectiveCamera, Scene, WebGPURenderer } from 'three/webgpu';
import type { CaseView, DeductionResult, Link } from '../case/schema';
import type { CollapseTrack } from '../physics/track';
import type { GameClock } from './clock';
import type { EventBus, GameEvents, Vec3 } from './events';
import type { SaveStore } from './save';
import type { SettingsStore } from './settings';
import type { StateMachine } from './state';
import type { Tier } from './tier';

export interface GameSystem {
  id: string;
  order: number;
  init(ctx: GameContext): void | Promise<void>;
  fixedUpdate?(ctx: GameContext, stepS: number): void;
  frame?(ctx: GameContext, alpha: number): void;
  dispose?(): void;
}

export interface GameContext {
  renderer: WebGPURenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  clock: GameClock;
  events: EventBus<GameEvents>;
  state: StateMachine;
  settings: SettingsStore;
  save: SaveStore;
  tier: Tier;
  uiRoot: HTMLElement;
  services: ServiceRegistry<Services>;
}

export type Services = {
  wind: WindField;
  diorama: DioramaService;
  picking: PickingService;
  caseRuntime: CaseRuntime;
  collapse: CollapseService;
  look: LookService;
  audio: AudioService;
};

export class ServiceRegistry<S extends object> {
  private readonly entries: { [K in keyof S]?: { value: S[K] } } = Object.create(null);

  provide<K extends keyof S>(name: K, value: S[K]): void {
    if (this.entries[name]) throw new Error(`Service already provided: ${String(name)}`);
    this.entries[name] = { value };
  }

  get<K extends keyof S>(name: K): S[K] {
    const entry = this.entries[name];
    if (!entry) throw new Error(`Missing service: ${String(name)}`);
    return entry.value;
  }
}

export type MaterialKind = 'clay' | 'wood' | 'metal' | 'salt' | 'cloth';

export interface WindField {
  direction: Vec3;
  intensity: number;
  sample(p: Vec3, out?: Vec3): Vec3;
}

export interface Diorama {
  id: string;
  sizeM: [width: number, depth: number];
  models: {
    id: string; url: string; at: Vec3; rotDeg: Vec3; material: MaterialKind;
    breakable?: { piecesUrl: string; kind: 'snap' | 'cut'; clickablePieces?: Record<string, string> };
    clickable?: boolean; nameId?: string;
  }[];
  camera: {
    target: Vec3; distance: number; pitchDeg: number; yawDeg: number;
    orbitLimitDeg: number; zoom: [number, number];
  };
  light: 'calm' | 'storm' | 'dusk';
}

export interface DioramaService {
  load(id: string): Promise<Diorama>;
  object(id: string): Object3D | undefined;
  current(): Diorama | null;
}

export interface PickingService {
  setClickable(ids?: string[]): void;
  focus(id: string | null): void;
}

export interface CaseRuntime {
  start(caseId: string): Promise<void>;
  view(): CaseView;
  findClue(clueId: string): void;
  hear(statementId: string): void;
  submit(causeId: string, links: Link[]): DeductionResult;
}

export interface CollapseService {
  /** `adjust` edits the one parsed and validated track before playback uses it. */
  prepare(dioramaId: string, adjust?: (track: CollapseTrack) => void): Promise<void>;
  play(): Promise<void>;
  skip(): void;
}

export interface LookService {
  setLight(preset: 'calm' | 'storm' | 'dusk', blendS?: number): void;
  setFocus(target: Vec3): void;
  material(kind: MaterialKind, opts?: { color?: string; inner?: boolean } | { inner: 'baked'; color: Color }): Material;
}

export interface AudioService {
  unlock(): Promise<void>;
  setStormIntensity(x: number): void;
  ui(sound: 'hover' | 'select' | 'back' | 'note'): void;
  voice(characterId: string, text: string): void;
}

export class SystemRunner {
  private readonly systems: GameSystem[];
  private readonly active: GameSystem[] = [];

  constructor(private readonly ctx: GameContext, systems: GameSystem[]) {
    this.systems = [...systems].sort((a, b) => a.order - b.order);
  }

  async init(reportError: (id: string, error: unknown) => void): Promise<string[]> {
    for (const system of this.systems) {
      try {
        await system.init(this.ctx);
        this.active.push(system);
      } catch (error) {
        reportError(system.id, error);
      }
    }
    return this.active.map(system => system.id);
  }

  fixedUpdate(stepS: number): void {
    for (const system of this.active) system.fixedUpdate?.(this.ctx, stepS);
  }

  frame(alpha: number): void {
    for (const system of this.active) system.frame?.(this.ctx, alpha);
  }
}
