import { DecisionOutcome } from '../types/flow-dsl';

/** Salesforce evaluates named rules in their declared order; default is fallback. */
export function orderedDecisionOutcomes(outcomes: DecisionOutcome[]): DecisionOutcome[] {
  return [
    ...outcomes.filter((outcome) => !outcome.isDefault),
    ...outcomes.filter((outcome) => outcome.isDefault),
  ];
}
