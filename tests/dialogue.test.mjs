import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
after(() => vite.close());
const { DialogueBox } = await vite.ssrLoadModule('/src/ui/DialogueBox.ts');

function fixture(option, action = () => {}) {
  const events = [];
  const dlg = Object.create(DialogueBox.prototype);
  dlg.node = { say: 'Question', opts: [option] };
  dlg.script = { start: 'root', nodes: {} };
  dlg.hooks = { sfx: k => events.push(k), onAct: (act, close) => { events.push(act); action(close, dlg); } };
  dlg.close = () => { events.push('close'); dlg.hooks = null; dlg.script = null; dlg.node = null; };
  dlg.show = id => events.push(`show:${id}`);
  return { dlg, events };
}

test('an action with a destination executes once and shows its confirmation', () => {
  const { dlg, events } = fixture({ act: 'accept_side_quest', goto: 'accepted' });
  dlg.choose(0);
  assert.deepEqual(events, ['select', 'accept_side_quest', 'show:accepted']);
});

test('closing or replacing a conversation during an action prevents stale navigation', () => {
  for (const action of [(close) => close(), (_close, dlg) => { dlg.script = {}; }]) {
    const { dlg, events } = fixture({ act: 'accept_side_quest', goto: 'accepted' }, action);
    dlg.choose(0);
    assert.equal(events.includes('show:accepted'), false);
  }
});

test('terminal actions still close before opening menus and end never dispatches', () => {
  const shop = fixture({ act: 'shop' }); shop.dlg.choose(0);
  assert.deepEqual(shop.events, ['select', 'close', 'shop']);
  const end = fixture({ act: 'end', goto: 'ignored' }); end.dlg.choose(0);
  assert.deepEqual(end.events, ['select', 'close']);
  const nav = fixture({ goto: 'chat' }); nav.dlg.choose(0);
  assert.deepEqual(nav.events, ['select', 'show:chat']);
});
