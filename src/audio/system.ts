import type { ZZFX } from 'zzfx';
import type { Case } from '../case/schema';
import type { GameContext, GameSystem } from '../core/system';
import { Mixer } from './mixer';
import type { Score, ScorePhase } from './score';
import { voiceFor } from './voice';

// The case service's public view contains evidence, while figure voices live in case data.
const cases = Object.values(import.meta.glob<Case>('/content/cases/**/*.json', { eager: true, import: 'default' }));

function install(ctx: GameContext, synth?: typeof ZZFX) {
  const { events, services } = ctx;
  const wind = services.get('wind');
  const diorama = services.get('diorama');
  let volumes = ctx.settings.load().volumes;
  let cast: Case['characters'] = [];
  let intensity = 0;
  let phase: ScorePhase = 'calm';
  let raw: AudioContext | undefined;
  let mixer: Mixer | undefined;
  let score: Score | undefined;
  let loadingScore = false;
  let disposed = false;

  function startScore() {
    const context = raw;
    const mix = mixer;
    if (!mix || context?.state !== 'running' || disposed || score || loadingScore) return;
    if (ctx.state.state === 'boot' || ctx.state.state === 'title') return;
    loadingScore = true;
    void import('./score').then(({ Score }) => {
      if (!disposed) score = new Score(context, mix.music);
    }).catch(error => console.warn('Could not start the score.', error))
      .finally(() => { loadingScore = false; });
  }

  async function unlock() {
    if (disposed || !synth) throw new Error('Game audio is unavailable.');
    // ZzFX constructs a native context on import. Reuse it for every bus and Tone.
    raw ??= synth.audioContext.state === 'closed' ? new AudioContext() : synth.audioContext;
    const resumed = raw.state === 'running' ? undefined : raw.resume();
    if (!mixer) {
      mixer = new Mixer(raw, volumes, synth);
      mixer.setStormIntensity(intensity);
      updatePan();
    }
    await resumed;
    if (raw.state !== 'running') throw new Error(`Audio context is ${raw.state} after resume.`);
    startScore();
  }

  function onPress() {
    if (!raw || raw.state !== 'running' || !mixer) {
      void unlock().catch(error => console.warn('Could not unlock game audio.', error));
    }
  }

  function setStormIntensity(value: number) {
    intensity = value;
    mixer?.setStormIntensity(value);
  }

  function updatePan() {
    if (!mixer) return;
    const [x, y, z] = wind.direction;
    const length = Math.hypot(x, y, z);
    // The first matrix column is camera-local +X expressed in world space.
    ctx.camera.updateWorldMatrix(true, false);
    const right = ctx.camera.matrixWorld.elements;
    const norm = length * Math.hypot(right[0], right[1], right[2]);
    mixer.setPan(norm ? Math.max(-1, Math.min(1, (x * right[0] + y * right[1] + z * right[2]) / norm)) : 0);
  }

  const unsubscribe = events.onAny(event => {
    switch (event.type) {
      case 'settings:change':
        volumes = event.payload.settings.volumes;
        mixer?.setVolumes(volumes);
        break;
      case 'case:start':
        cast = cases.find(c => c.id === event.payload.caseId)?.characters ?? [];
        phase = 'calm';
        setStormIntensity(0);
        mixer?.stopSpeech();
        break;
      case 'state:change':
        if (event.payload.to === 'hub') {
          phase = 'calm';
          setStormIntensity(0);
        }
        startScore();
        break;
      case 'storm:phase': {
        const storm = event.payload;
        phase = storm.phase === 'calm' || storm.phase === 'after' ? storm.phase : 'storm';
        setStormIntensity(storm.intensity);
        break;
      }
      case 'impact':
        mixer?.strike(event.payload.material, event.payload.speed, 'impact');
        break;
      case 'break': {
        if (!mixer) break;
        const { kind, objectId } = event.payload;
        const material = diorama.current()?.models.find(model => model.id === objectId)?.material;
        // Break events have no velocity. A severed attachment is quieter than a snap.
        mixer.strike(material ?? (kind === 'cut' ? 'cloth' : 'clay'), kind === 'cut' ? 5 : 8, kind);
        break;
      }
      case 'pick:hover':
        if (event.payload.objectId) mixer?.ui('hover');
        break;
      case 'pick:select':
        mixer?.ui('select');
        break;
      case 'ui:panel':
        if (event.payload.panel !== 'dialogue') mixer?.stopSpeech();
        mixer?.ui(event.payload.panel === null ? 'back' : 'note');
        break;
      case 'clue:found':
        mixer?.ui('note');
        break;
    }
  });

  services.provide('audio', {
    unlock, setStormIntensity,
    ui(sound) { mixer?.ui(sound); },
    voice(id, text) { mixer?.voice(voiceFor(cast, id), text); },
  });
  if (synth) {
    window.addEventListener('pointerdown', onPress, true);
    window.addEventListener('keydown', onPress, true);
    // Touch browsers can grant activation on release instead of pointerdown.
    window.addEventListener('pointerup', onPress, true);
  }
  return {
    frame() {
      updatePan();
      if (raw?.state === 'running') score?.schedule(phase, raw.currentTime + 0.12);
    },
    dispose() {
      disposed = true;
      if (synth) {
        window.removeEventListener('pointerdown', onPress, true);
        window.removeEventListener('keydown', onPress, true);
        window.removeEventListener('pointerup', onPress, true);
      }
      unsubscribe();
      mixer?.dispose();
      if (score) score.dispose(); // Disposes the Tone wrapper and its underlying context.
      else {
        const context = raw ?? synth?.audioContext;
        if (context && context.state !== 'closed') void context.close();
      }
    },
  };
}

let active: ReturnType<typeof install> | undefined;

export default {
  id: 'audio', order: 95,
  async init(ctx) {
    const synth = typeof AudioContext !== 'undefined' ? (await import('zzfx')).ZZFX : undefined;
    active = install(ctx, synth);
  },
  frame() { active?.frame(); },
  dispose() { active?.dispose(); active = undefined; },
} satisfies GameSystem;
