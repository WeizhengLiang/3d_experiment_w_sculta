import type { GameEvents } from '../core/events';
import { freshSave, type SaveData } from '../core/save';
import type { CaseRuntime as RuntimeService, GameContext } from '../core/system';
import { CaseFlow } from './flow';
import type { Case, CaseView, DeductionResult, Link } from './schema';

export type CaseLoader = (id: string) => Promise<Case>;

export class CaseRuntime implements RuntimeService {
  private flow?: CaseFlow;
  private starting = false;
  private disposed = false;
  private progress = freshSave();
  private unsavedProgress = false;
  private readonly unsubscribe: (() => void)[];

  constructor(private readonly ctx: GameContext, private readonly load: CaseLoader) {
    this.unsubscribe = [
      ctx.events.on('pick:select', ({ objectId }) => {
        if (ctx.state.state !== 'investigate') return;
        const matches = this.availableClues().filter(clue => clue.objectId === objectId);
        for (const clue of matches) this.findClue(clue.id);
      }),
      ctx.events.on('ui:panel', ({ panel }) => {
        if (!this.flow) return;
        if (panel === 'board' && ctx.state.state === 'investigate') ctx.state.goto('deduce');
        if (panel === null && ctx.state.state === 'deduce') ctx.state.goto('investigate');
      }),
      ctx.events.on('state:change', change => this.stateChanged(change)),
    ];
  }

  async start(caseId: string) {
    const state = this.ctx.state.state;
    if (this.disposed || this.starting || (state !== 'hub' && state !== 'caseIntro')) {
      throw new Error(`Cannot start case "${caseId}" in ${state}.`);
    }
    this.starting = true;
    try {
      const data = await this.load(caseId);
      if (this.disposed) return;
      if (!this.unsavedProgress) this.progress = this.ctx.save.load().save;
      this.flow = new CaseFlow(this.ctx, data);
      await this.flow.start();
    } catch (error) {
      this.flow?.dispose();
      this.flow = undefined;
      throw error;
    } finally {
      this.starting = false;
    }
  }

  private saveProgress() {
    this.unsavedProgress = !this.ctx.save.save(this.progress);
  }

  private stateChanged(change: GameEvents['state:change']) {
    if (!this.flow) return;
    this.progress.currentState = change.to;
    this.saveProgress();
    this.flow.stateChanged(change);
    if (change.from === 'investigate' || change.to === 'investigate') this.updatePicking();
    if (change.to === 'hub') {
      this.flow.dispose();
      this.flow = undefined;
    }
  }

  private discoveries(book: SaveData['cluesFound']): string[] {
    const id = this.flow?.data.id;
    return id && Object.hasOwn(book, id) ? book[id] : [];
  }

  private availableClues() {
    const found = this.discoveries(this.progress.cluesFound);
    return this.flow?.data.clues.filter(clue => !found.includes(clue.id)
      && (clue.requires ?? []).every(id => found.includes(id))) ?? [];
  }

  private updatePicking() {
    const ids = new Set<string>();
    if (this.ctx.state.state === 'investigate') {
      for (const clue of this.availableClues()) ids.add(clue.objectId);
      for (const character of this.flow?.data.characters ?? []) ids.add(character.id);
    }
    this.ctx.services.get('picking').setClickable([...ids]);
  }

  view(): CaseView {
    const data = this.flow?.data;
    if (!data) return { caseId: '', clues: [], statements: [], causes: [], solved: false };
    const found = this.discoveries(this.progress.cluesFound);
    const heard = this.discoveries(this.progress.statementsHeard);
    return {
      caseId: data.id, solved: this.progress.casesSolved.includes(data.id),
      clues: data.clues.map(({ id }) => ({ id, found: found.includes(id) })),
      statements: data.statements.map(({ id, characterId, unlockedBy }) => ({
        id, characterId, unlocked: (unlockedBy ?? []).every(clue => found.includes(clue)), heard: heard.includes(id),
      })),
      causes: data.causes.map(({ id }) => ({ id })),
    };
  }

  findClue(clueId: string) {
    const data = this.flow?.data;
    if (!data || this.ctx.state.state !== 'investigate' || !this.availableClues().some(c => c.id === clueId)) return;
    this.progress.cluesFound[data.id] = [...this.discoveries(this.progress.cluesFound), clueId];
    this.saveProgress();
    this.updatePicking();
    this.ctx.events.emit({ type: 'clue:found', payload: { caseId: data.id, clueId } });
  }

  hear(statementId: string) {
    if (this.ctx.state.state !== 'investigate') return;
    const view = this.view();
    const statement = view.statements.find(s => s.id === statementId);
    if (!statement?.unlocked || statement.heard) return;
    this.progress.statementsHeard[view.caseId] = [...this.discoveries(this.progress.statementsHeard), statementId];
    this.saveProgress();
    this.ctx.events.emit({ type: 'statement:heard', payload: { caseId: view.caseId, statementId } });
  }

  submit(causeId: string, links: Link[]): DeductionResult {
    const data = this.flow?.data;
    if (!data || this.ctx.state.state !== 'deduce') return { correct: false, feedbackId: '', wrongLinks: [...links] };
    const { events, state } = this.ctx;
    events.emit({ type: 'deduction:submit', payload: { caseId: data.id, causeId, links } });
    const remaining = new Set(data.answer.links);
    const found = this.discoveries(this.progress.cluesFound);
    const heard = this.discoveries(this.progress.statementsHeard);
    const wrongLinks = links.filter(({ clueId, statementId }) => {
      const expected = data.answer.links.find(link => link.clueId === clueId && link.statementId === statementId);
      return !expected || !found.includes(clueId) || !heard.includes(statementId) || !remaining.delete(expected);
    });
    const correct = causeId === data.answer.causeId && remaining.size === 0 && wrongLinks.length === 0;
    const feedbackId = data.feedback.find(f => f.id === (correct ? 'correct' : 'retry'))?.id ?? '';
    if (correct) {
      if (!this.progress.casesSolved.includes(data.id)) this.progress.casesSolved.push(data.id);
      state.goto('caseResult');
    }
    events.emit({ type: 'deduction:result', payload: { caseId: data.id, correct, feedbackId } });
    return { correct, feedbackId, wrongLinks };
  }

  fixedUpdate(stepS: number) {
    this.flow?.fixedUpdate(stepS);
  }

  dispose() {
    this.disposed = true;
    for (const off of this.unsubscribe) off();
    this.flow?.dispose();
    this.flow = undefined;
  }
}
