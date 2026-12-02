import type { FolderOutcome } from './apply';

/**
 * The part of the status bar's view that decides what to suggest. It is a
 * plain shape, free of vscode, so the decision can be unit-tested.
 */
export type AdviceInput =
  | { kind: 'off' | 'working' | 'claudeCodeMissing' | 'claudeCodeTooOld' }
  | { kind: 'done'; outcomes: readonly FolderOutcome[]; retrying: boolean };

/** What the user should do next, if anything. */
export type Advice =
  /** Nothing is wrong. */
  | { kind: 'none' }
  /** The extension is about to check again by itself. */
  | { kind: 'wait' }
  /** The Claude Code extension is not installed where this extension runs. */
  | { kind: 'installClaudeCode' }
  /** The installed Claude Code cannot answer the trust check. */
  | { kind: 'updateClaudeCode' }
  /** Checking again is the way forward, after the step `because` names. */
  | { kind: 'checkAgain'; because: 'transientFailure' | 'notSetUp' | 'configUnreadable' }
  /** Claude Code ignores its trust records, so another record cannot help. */
  | { kind: 'recordsIgnored' }
  /** The path itself is the problem; checking again changes nothing. */
  | { kind: 'unsafePath' }
  /** An unexpected error; the log has the whole message. */
  | { kind: 'readLog' };

/** The menu item that carries out the advice, when one does. */
export type MenuAction = 'checkAgain' | 'updateClaudeCode' | 'showLog';

export function adviceFor(view: AdviceInput): Advice {
  switch (view.kind) {
    case 'off':
    case 'working':
      return { kind: 'none' };
    case 'claudeCodeMissing':
      return { kind: 'installClaudeCode' };
    case 'claudeCodeTooOld':
      return { kind: 'updateClaudeCode' };
    case 'done':
      return adviceForOutcomes(view.outcomes, view.retrying);
  }
}

/**
 * One piece of advice for a whole check. When folders ended differently, the
 * problem the user must act on first wins: an outdated Claude Code blocks
 * every folder, an unknown error needs the log before anything else, and a
 * passing failure only needs another try.
 */
function adviceForOutcomes(outcomes: readonly FolderOutcome[], retrying: boolean): Advice {
  const failed = (reason: FolderOutcome['reason']): boolean =>
    outcomes.some((outcome) => outcome.state === 'failed' && (outcome.reason ?? 'other') === reason);
  const has = (state: FolderOutcome['state']): boolean => outcomes.some((outcome) => outcome.state === state);

  if (has('claudeCodeTooOld')) {
    return { kind: 'updateClaudeCode' };
  }
  if (retrying) {
    return { kind: 'wait' };
  }
  if (failed('other')) {
    return { kind: 'readLog' };
  }
  if (failed('configUnreadable')) {
    return { kind: 'checkAgain', because: 'configUnreadable' };
  }
  if (failed('stillUntrusted')) {
    return { kind: 'recordsIgnored' };
  }
  if (failed('lockBusy') || failed('checkTimedOut')) {
    return { kind: 'checkAgain', because: 'transientFailure' };
  }
  if (has('unsafePath')) {
    return { kind: 'unsafePath' };
  }
  if (has('noConfigFile')) {
    return { kind: 'checkAgain', because: 'notSetUp' };
  }
  return { kind: 'none' };
}

/** The menu item to point at for the advice; undefined when no item carries it out. */
export function menuActionFor(advice: Advice): MenuAction | undefined {
  switch (advice.kind) {
    case 'installClaudeCode':
    case 'checkAgain':
      return 'checkAgain';
    case 'updateClaudeCode':
      return 'updateClaudeCode';
    case 'readLog':
      return 'showLog';
    case 'none':
    case 'wait':
    case 'recordsIgnored':
    case 'unsafePath':
      return undefined;
  }
}
