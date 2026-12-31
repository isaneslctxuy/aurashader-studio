import test from 'node:test';
import assert from 'node:assert/strict';
import { SHADERS, VERTEX_SHADER } from '../engine/shaders.js';
import { hexToVec3 } from '../engine/webglEngine.js';
import { generateReactComponent, generateVanillaHtml, generateRawGlsl } from '../engine/codeGenerator.js';

test('hexToVec3 converts 6-digit and 3-digit hex accurately', () => {
  const w = hexToVec3('#FFFFFF');
  assert.deepEqual(w, [1, 1, 1]);
  const b = hexToVec3('#000');
  assert.deepEqual(b, [0, 0, 0]);
});

test('all 4 GLSL shaders have balanced braces, main(), and gl_FragColor', () => {
  assert.ok(VERTEX_SHADER.includes('gl_Position'));
  for (const [id, s] of Object.entries(SHADERS)) {
    assert.ok(s.fragment.includes('void main()'), `Missing main() in ${id}`);
    assert.ok(s.fragment.includes('gl_FragColor'), `Missing gl_FragColor in ${id}`);
    const open = (s.fragment.match(/\{/g) || []).length;
    const close = (s.fragment.match(/\}/g) || []).length;
    assert.equal(open, close, `Unbalanced braces in ${id}`);
  }
});

test('codeGenerator emits valid zero-dependency React, Vanilla HTML, and GLSL exports', () => {
  for (const s of Object.values(SHADERS)) {
    const params = { shaderId: s.id, ...s.defaults };
    const tsx = generateReactComponent(params);
    assert.ok(tsx.includes('export function AuraBackground'));
    assert.ok(tsx.includes('prefers-reduced-motion'));
    assert.ok(!tsx.includes('NaN'));

    const html = generateVanillaHtml(params);
    assert.ok(html.includes('<!DOCTYPE html>'));
    assert.ok(html.includes('gl.drawArrays'));

    const glsl = generateRawGlsl(params);
    assert.ok(glsl.includes('precision highp float;'));
  }
});
