import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { adviceFor, menuActionFor, type Advice } from '../../src/core/advice';
import type { FolderOutcome } from '../../src/core/apply';

const done = (outcomes: FolderOutcome[], retrying = false) => ({ kind: 'done' as const, outcomes, retrying });
const failed = (reason: FolderOutcome['reason'], folder = '/home/alex'): FolderOutcome => ({
  folder,
  state: 'failed',
  reason,
  error: 'x',
});

describe('adviceFor', () => {
  it('has nothing to suggest while off, while checking, or when every folder is fine', () => {
    assert.deepEqual(adviceFor({ kind: 'off' }), { kind: 'none' });
    assert.deepEqual(adviceFor({ kind: 'working' }), { kind: 'none' });
    assert.deepEqual(
      adviceFor(
        done([
          { folder: '/home/alex', state: 'alreadyTrusted' },
          { folder: '/home/alex/project', state: 'marked' },
        ]),
      ),
      { kind: 'none' },
    );
  });

  it('points at the Claude Code extension when it is missing or too old', () => {
    assert.deepEqual(adviceFor({ kind: 'claudeCodeMissing' }), { kind: 'installClaudeCode' });
    assert.deepEqual(adviceFor({ kind: 'claudeCodeTooOld' }), { kind: 'updateClaudeCode' });
    assert.deepEqual(adviceFor(done([{ folder: '/home/alex', state: 'claudeCodeTooOld' }])), {
      kind: 'updateClaudeCode',
    });
  });

  it('asks the user to wait while an automatic check is pending', () => {
    assert.deepEqual(adviceFor(done([failed('lockBusy')], true)), { kind: 'wait' });
  });

  it('suggests checking again for a busy lock or a slow answer once the automatic checks are over', () => {
    assert.deepEqual(adviceFor(done([failed('lockBusy')])), { kind: 'checkAgain', because: 'transientFailure' });
    assert.deepEqual(adviceFor(done([failed('checkTimedOut')])), {
      kind: 'checkAgain',
      because: 'transientFailure',
    });
  });

  it('names the step that must come before checking again', () => {
    assert.deepEqual(adviceFor(done([{ folder: '/home/alex', state: 'noConfigFile' }])), {
      kind: 'checkAgain',
      because: 'notSetUp',
    });
    assert.deepEqual(adviceFor(done([failed('configUnreadable')])), {
      kind: 'checkAgain',
      because: 'configUnreadable',
    });
  });

  it('says when checking again cannot help', () => {
    assert.deepEqual(adviceFor(done([failed('stillUntrusted')])), { kind: 'recordsIgnored' });
    assert.deepEqual(adviceFor(done([{ folder: '/home/alex', state: 'unsafePath' }])), { kind: 'unsafePath' });
  });

  it('sends an unknown error to the log', () => {
    assert.deepEqual(adviceFor(done([failed('other')])), { kind: 'readLog' });
    assert.deepEqual(adviceFor(done([failed(undefined)])), { kind: 'readLog' });
  });

  it('picks the problem to act on first when folders ended differently', () => {
    const mixed = [
      { folder: '/home/alex', state: 'alreadyTrusted' } as FolderOutcome,
      failed('lockBusy', '/home/alex/a'),
      failed('other', '/home/alex/b'),
    ];
    assert.deepEqual(adviceFor(done(mixed)), { kind: 'readLog' });
    assert.deepEqual(adviceFor(done([...mixed, { folder: '/home/alex/c', state: 'claudeCodeTooOld' }])), {
      kind: 'updateClaudeCode',
    });
    // A pending automatic check outranks everything but an outdated Claude Code.
    assert.deepEqual(adviceFor(done(mixed, true)), { kind: 'wait' });
  });
});

describe('menuActionFor', () => {
  it('maps each advice to the menu item that carries it out', () => {
    const expect = (advice: Advice, action: ReturnType<typeof menuActionFor>) =>
      assert.equal(menuActionFor(advice), action, advice.kind);
    expect({ kind: 'none' }, undefined);
    expect({ kind: 'wait' }, undefined);
    expect({ kind: 'installClaudeCode' }, 'checkAgain');
    expect({ kind: 'updateClaudeCode' }, 'updateClaudeCode');
    expect({ kind: 'checkAgain', because: 'transientFailure' }, 'checkAgain');
    expect({ kind: 'checkAgain', because: 'notSetUp' }, 'checkAgain');
    expect({ kind: 'checkAgain', because: 'configUnreadable' }, 'checkAgain');
    expect({ kind: 'recordsIgnored' }, undefined);
    expect({ kind: 'unsafePath' }, undefined);
    expect({ kind: 'readLog' }, 'showLog');
  });
});
