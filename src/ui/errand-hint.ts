import type { ActiveModel } from '../chat/store';
import { costOf, formatCost } from '../core/cost';
import { formatCount } from '../core/format';
import { errandFor } from '../core/note-taking';

/** Lo que cuesta que Bolo anote, con el modelo que se usa ahora. */
export function errandHint(active: ActiveModel | undefined): string {
  const { tokens } = errandFor({ inProject: false, hasMemories: true });
  const cost = active?.price ? costOf(active.price, tokens, 0) : 0;
  return `Suma unos ${formatCount(tokens)} tokens a cada pregunta${cost > 0 ? `, ${formatCost(cost)}` : ''}.`;
}
