import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderMarcacao } from '../../public/js/logica/marcacao.js';

test('escapa HTML bruto (img onerror)', () => {
  const html = renderMarcacao('<img src=x onerror=alert(1)>');
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&lt;img'));
});

test('aplica código e negrito', () => {
  const html = renderMarcacao('use `:hover` **sempre**');
  assert.ok(html.includes('<code>:hover</code>'));
  assert.ok(html.includes('<strong>sempre</strong>'));
});

test('não cria link para javascript:', () => {
  const html = renderMarcacao('[x](javascript:alert(1))');
  assert.ok(!html.includes('href="javascript'));
});

test('cria link seguro para https', () => {
  const html = renderMarcacao('veja https://exemplo.com/a?b=1&c=2');
  assert.ok(html.includes('<a href="https://exemplo.com/a?b=1&amp;c=2" target="_blank" rel="noopener">'));
});

test('lista com "- " vira ul/li', () => {
  const html = renderMarcacao('- um\n- dois');
  assert.ok(html.includes('<ul><li>um</li><li>dois</li></ul>'));
});

test('quebra de linha vira br', () => {
  const html = renderMarcacao('a\nb');
  assert.ok(html.includes('a<br>b'));
});

test('escapa aspas em texto', () => {
  const html = renderMarcacao(`"oi" 'tchau'`);
  assert.ok(!html.includes('"oi"'));
  assert.ok(html.includes('&quot;oi&quot;'));
  assert.ok(html.includes('&#39;tchau&#39;'));
});
