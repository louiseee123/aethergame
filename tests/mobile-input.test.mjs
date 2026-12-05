import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';

const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
after(() => vite.close());
const { ThirdPersonCameraController } = await vite.ssrLoadModule('/src/systems/ThirdPersonCameraController.ts');
const { PlayerController } = await vite.ssrLoadModule('/src/systems/PlayerController.ts');

test('camera ignores a stick finger during look, supports pinch, and resumes without jumping', () => {
  const oldWindow = globalThis.window;
  const handlers = new Map();
  globalThis.window = { addEventListener() {} };
  try {
    const canvas = { addEventListener(type, fn) { handlers.set(type, fn); } };
    const cam = new ThirdPersonCameraController(new THREE.PerspectiveCamera(), canvas, {});
    const touch = (id,x,y) => ({identifier:id,clientX:x,clientY:y});
    const dispatch = (type, own, all = own) => handlers.get(type)({targetTouches:own,touches:all,changedTouches:own});
    const stick = touch(1,50,700), one=touch(2,250,300);
    dispatch('touchstart',[one],[stick,one]);
    dispatch('touchmove',[touch(2,280,300)],[stick,touch(2,280,300)]);
    assert.ok(cam.yaw < -.1, 'one canvas finger rotates even while another finger holds the stick');
    assert.equal(cam.distance, 6.2, 'stick + look does not zoom');
    const before = cam.yaw;
    dispatch('touchstart',[touch(2,280,300),touch(3,340,300)]);
    dispatch('touchmove',[touch(2,260,300),touch(3,360,300)]);
    assert.ok(cam.distance < 6.2, 'two canvas fingers pinch to zoom');
    assert.equal(cam.yaw,before, 'pinch does not rotate');
    dispatch('touchend',[touch(3,360,300)]);
    dispatch('touchmove',[touch(3,365,300)]);
    assert.ok(Math.abs(cam.yaw-before) < .04, 'remaining finger starts from its current position');
  } finally { globalThis.window = oldWindow; }
});

test('disabling player controls clears any held touch movement', () => {
  const player = Object.create(PlayerController.prototype);
  player.touchMoveX = .8; player.touchMoveZ = -.5;
  player.setControlsEnabled(false);
  assert.equal(player.touchMoveX,0); assert.equal(player.touchMoveZ,0);
  assert.equal(player.locomotionMode,'idle');
});

test('repeated interaction prompts preserve their touch target across frames', async () => {
  const { UIManager } = await vite.ssrLoadModule('/src/systems/UIManager.ts');
  let writes = 0;
  const mobile = { classList: { add() {}, remove() {} }, set innerHTML(_v) { writes++; }, setAttribute() {} };
  const ui = { root: { querySelector: () => mobile }, hudInteractPrompt: { classList: { add() {}, remove() {} }, innerHTML: '' }, promptKey: '' };
  const prompt = { key: 'E', icon: 'chat', label: 'Talk' };
  UIManager.prototype.setInteractionPrompt.call(ui, prompt);
  UIManager.prototype.setInteractionPrompt.call(ui, prompt);
  assert.equal(writes, 1, 'do not replace the button children during a touch');
});
