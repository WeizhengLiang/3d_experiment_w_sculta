import type { AuthoredCase } from './lib/data';

function reachableClues(clues: AuthoredCase['clues']) {
  const found = new Set<string>();
  let previous: number;
  do {
    previous = found.size;
    for (const clue of clues) {
      if ((clue.requires ?? []).every(id => found.has(id))) found.add(clue.id);
    }
  } while (found.size !== previous);
  return found;
}

/** An empty list means the references, reachability, contradictions and unique answer all check out. */
export function solveCase(data: AuthoredCase, strings: Readonly<Record<string, string>>): string[] {
  const errors: string[] = [];
  function ids(kind: string, rows: { id: string }[]) {
    const seen = new Set<string>();
    for (const { id } of rows) {
      if (seen.has(id)) errors.push(`Duplicate ${kind} id "${id}".`);
      seen.add(id);
    }
    return seen;
  }
  const known = {
    cause: ids('cause', data.causes), character: ids('character', data.characters),
    clue: ids('clue', data.clues), statement: ids('statement', data.statements),
    text: new Set(Object.keys(strings)),
  };
  function check(path: string, kind: keyof typeof known, ...references: string[]) {
    for (const id of references) {
      if (!known[kind].has(id)) errors.push(`${path}: unknown ${kind} id "${id}".`);
    }
  }

  const found = reachableClues(data.clues);
  check('title', 'text', data.title);
  check('introTextId', 'text', data.introTextId);
  data.clues.forEach((clue, i) => {
    check(`clues[${i}].titleId`, 'text', clue.titleId);
    check(`clues[${i}].textId`, 'text', clue.textId);
    check(`clues[${i}].requires`, 'clue', ...(clue.requires ?? []));
    if (!found.has(clue.id)) errors.push(`Unreachable clue "${clue.id}" (requires: ${clue.requires?.join(', ')}).`);
  });
  data.characters.forEach((character, i) => check(`characters[${i}].nameId`, 'text', character.nameId));
  data.statements.forEach((statement, i) => {
    check(`statements[${i}].textId`, 'text', statement.textId);
    check(`statements[${i}].characterId`, 'character', statement.characterId);
    check(`statements[${i}].unlockedBy`, 'clue', ...(statement.unlockedBy ?? []));
    check(`statements[${i}].contradictedBy`, 'clue', ...(statement.contradictedBy ?? []));
    if (statement.unlockedBy?.some(id => !found.has(id))) {
      errors.push(`Unreachable statement "${statement.id}" (unlockedBy: ${statement.unlockedBy.join(', ')}).`);
    }
  });
  data.causes.forEach((cause, i) => {
    check(`causes[${i}].textId`, 'text', cause.textId);
    check(`causes[${i}].supportedBy`, 'clue', ...cause.supportedBy);
    check(`causes[${i}].ruledOutBy`, 'clue', ...cause.ruledOutBy);
  });
  data.feedback.forEach((feedback, i) => check(`feedback[${i}].textId`, 'text', feedback.textId));

  check('answer.causeId', 'cause', data.answer.causeId);
  data.answer.links.forEach(({ statementId, clueId }, i, links) => {
    check(`answer.links[${i}].statementId`, 'statement', statementId);
    check(`answer.links[${i}].clueId`, 'clue', clueId);
    const statement = data.statements.find(s => s.id === statementId);
    if (statement && known.clue.has(clueId) && !statement.contradictedBy?.includes(clueId)) {
      errors.push(`Answer link "${statementId}" → "${clueId}" is not a declared contradiction.`);
    }
    if (links.findIndex(link => link.statementId === statementId && link.clueId === clueId) < i) {
      errors.push(`Duplicate answer link "${statementId}" → "${clueId}".`);
    }
  });

  const consistent = data.causes.filter(cause => cause.supportedBy.length > 0
    && cause.supportedBy.every(id => found.has(id)) && !cause.ruledOutBy.some(id => found.has(id)));
  if (!consistent.length) errors.push('No consistent cause is supported by the reachable clues.');
  else if (consistent.length > 1) errors.push(`Multiple consistent causes: ${consistent.map(c => c.id).join(', ')}.`);
  else if (consistent[0].id !== data.answer.causeId) {
    errors.push(`Consistent cause "${consistent[0].id}" differs from answer "${data.answer.causeId}".`);
  }
  return errors;
}
