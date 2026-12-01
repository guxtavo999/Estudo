// Cabeçalhos e políticas de segurança do site. A CSP fica numa <meta> do index.html para valer
// também no servidor local (php -S não lê .htaccess); o .htaccess cobre o que a <meta> não faz.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ler = (caminho) => readFileSync(new URL(`../../public/${caminho}`, import.meta.url), 'utf8');

function csp() {
  const m = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(ler('index.html'));
  assert.ok(m, 'index.html precisa da <meta> Content-Security-Policy');
  return Object.fromEntries(m[1].split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
    const [nome, ...valores] = d.split(/\s+/);
    return [nome, valores];
  }));
}

test('CSP: scripts só do próprio site, sem eval nem inline', () => {
  const p = csp();
  assert.deepEqual(p['script-src'], ["'self'"]);
  assert.deepEqual(p['object-src'], ["'none'"]);
  assert.deepEqual(p['base-uri'], ["'self'"]);
  assert.deepEqual(p['connect-src'], ["'self'"]);
  assert.ok(p['default-src'].includes("'self'"));
  for (const valores of Object.values(p)) assert.ok(!valores.includes("'unsafe-eval'"));
});

test('CSP: libera só o que o app usa (fontes do Google, capas https, blobs)', () => {
  const p = csp();
  assert.ok(p['style-src'].includes('https://fonts.googleapis.com'));
  assert.deepEqual(p['font-src'], ['https://fonts.gstatic.com']);
  // http: também: o servidor aceita capas http (Links::imagemValida) e elas apareciam antes da CSP.
  for (const v of ["'self'", 'https:', 'http:', 'data:', 'blob:']) assert.ok(p['img-src'].includes(v), `img-src sem ${v}`);
});

// Antivírus como o Kaspersky acrescentam diretivas ao fim da CSP sem pôr ";" antes.
test('CSP termina com ";" para extensões que acrescentam diretivas', () => {
  const m = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(ler('index.html'));
  assert.ok(m[1].trimEnd().endsWith(';'));
});

test('index.html não manda o endereço do app para outros sites (referrer)', () => {
  assert.match(ler('index.html'), /<meta name="referrer" content="same-origin">/);
});

test('.htaccess: anti-iframe, nosniff e Referrer-Policy em todas as respostas', () => {
  const h = ler('.htaccess');
  assert.match(h, /Header always set X-Frame-Options "DENY"/);
  assert.match(h, /Header always set Content-Security-Policy "frame-ancestors 'none'"/);
  assert.match(h, /Header always set X-Content-Type-Options "nosniff"/);
  assert.match(h, /Header always set Referrer-Policy "same-origin"/);
});
