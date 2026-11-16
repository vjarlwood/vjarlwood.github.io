'use strict';

const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { createApp } = require('../server');

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function post(server, path, form) {
  const body = new URLSearchParams(form).toString();
  const { port } = server.address();
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path,
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(body),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => resolve({ status: res.statusCode, body: data }));
      }
    );
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

// Charges utiles SSTI classiques qui FONCTIONNAIENT sur la version vulnérable.
const SSTI_PAYLOADS = [
  '<%= 7*7 %>',
  '<%= process.version %>',
  '<%= process.mainModule.require("child_process").execSync("id").toString() %>',
  '<%- global.process.mainModule.require("os").hostname() %>',
  '${7*7}',
  '#{7*7}',
];

test('POST /preview : aucune charge SSTI n\'est exécutée (template fixe)', async (t) => {
  const server = await listen(createApp());
  t.after(() => server.close());

  for (const payload of SSTI_PAYLOADS) {
    // On essaie d'injecter le payload via tous les champs possibles.
    const res = await post(server, '/preview', {
      title: payload,
      body: payload,
      template: payload, // ignoré par le endpoint sécurisé
    });

    assert.strictEqual(res.status, 200);
    assert.ok(!res.body.includes('49'), `SSTI a calculé 49 pour: ${payload}`);
    assert.ok(
      !/v\d+\.\d+\.\d+/.test(res.body),
      `SSTI a fuité process.version pour: ${payload}`
    );
    assert.ok(
      !/uid=\d+/.test(res.body),
      `SSTI a exécuté une commande pour: ${payload}`
    );
  }
});

test('POST /preview/custom : Mustache n\'exécute aucun code', async (t) => {
  const server = await listen(createApp());
  t.after(() => server.close());

  for (const payload of SSTI_PAYLOADS) {
    const res = await post(server, '/preview/custom', { template: payload });
    assert.strictEqual(res.status, 200);
    assert.ok(!res.body.includes('49'), `Mustache a calculé 49 pour: ${payload}`);
    assert.ok(!/uid=\d+/.test(res.body), `Mustache a exécuté une commande: ${payload}`);
    assert.ok(!/v\d+\.\d+\.\d+/.test(res.body), `Mustache a fuité version: ${payload}`);
  }
});

test('POST /preview : le contenu utilisateur est échappé (pas de XSS brut)', async (t) => {
  const server = await listen(createApp());
  t.after(() => server.close());

  const res = await post(server, '/preview', {
    title: 'Hello',
    body: '<script>alert(1)</script>',
  });
  assert.strictEqual(res.status, 200);
  assert.ok(res.body.includes('Hello'));
  assert.ok(!res.body.includes('<script>alert(1)</script>'), 'XSS non échappé');
  assert.ok(res.body.includes('&lt;script&gt;'), 'le HTML doit être échappé');
});

test('POST /preview/custom : substitution Mustache légitime fonctionne', async (t) => {
  const server = await listen(createApp());
  t.after(() => server.close());

  const res = await post(server, '/preview/custom', {
    template: 'Bonjour {{title}} - {{body}}',
    title: 'Diana',
    body: 'OK',
  });
  assert.strictEqual(res.status, 200);
  assert.ok(res.body.includes('Bonjour Diana - OK'), 'substitution Mustache attendue');
});
