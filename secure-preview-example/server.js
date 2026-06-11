'use strict';

/*
 * App "Template Preview" — version SÉCURISÉE et prête à déployer.
 *
 * Remplace la version vulnérable qui faisait `ejs.render(req.body.template)`
 * (SSTI EJS -> RCE). EJS n'est pas sandboxé : un template = du JavaScript
 * exécuté côté serveur. Règle d'or : l'utilisateur fournit des DONNÉES,
 * jamais le TEMPLATE.
 *
 * Routes :
 *   GET  /                 -> redirige vers /preview
 *   GET  /preview          -> formulaire (UI)
 *   POST /preview          -> rend un template FIXE avec des données échappées
 *   GET  /preview/custom   -> formulaire gabarit libre (logic-less)
 *   POST /preview/custom   -> Mustache (aucune exécution de code)
 *   GET  /healthz          -> healthcheck
 */

const express = require('express');
const ejs = require('ejs');
const Mustache = require('mustache');

const PAGE_HEAD = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Template Preview</title>
<style>
  :root{color-scheme:light dark}
  body{font-family:system-ui,sans-serif;max-width:760px;margin:2rem auto;padding:0 1rem;line-height:1.5}
  h1{margin-bottom:.2rem}
  .muted{color:#888;margin-top:0}
  textarea,input{width:100%;box-sizing:border-box;font-family:ui-monospace,monospace;padding:.5rem;margin:.25rem 0 1rem}
  textarea{min-height:120px}
  button{padding:.6rem 1.2rem;border:0;border-radius:6px;background:#2563eb;color:#fff;cursor:pointer}
  .output{white-space:pre-wrap;background:#0001;border:1px solid #0002;border-radius:6px;padding:1rem;margin-top:1rem}
  nav a{margin-right:1rem}
  .note{font-size:.85rem;color:#888;margin-top:2rem}
</style></head><body>
<nav><a href="/preview">Données + template fixe</a><a href="/preview/custom">Gabarit libre (Mustache)</a></nav>`;

const PAGE_FOOT = `<p class="note">Rendu sécurisé : aucune entrée utilisateur n'est exécutée comme du code.</p>
</body></html>`;

// EJS sur du contenu serveur uniquement (jamais sur l'entrée client).
function escapeHtml(s) {
  return ejs.render('<%= v %>', { v: String(s) });
}

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.urlencoded({ extended: false, limit: '32kb' }));
  app.use(express.json({ limit: '32kb' }));

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
    next();
  });

  app.get('/healthz', (req, res) => res.type('text/plain').send('ok'));

  app.get('/', (req, res) => res.redirect(302, '/preview'));

  // ---- Mode 1 : template FIXE côté serveur + données utilisateur échappées ----
  const FIXED_TEMPLATE = '<h1><%= title %></h1>\n<p><%= body %></p>';

  function previewForm(values = { title: '', body: '' }, rendered) {
    return `${PAGE_HEAD}
<h1>Template Preview</h1>
<p class="muted">Le gabarit est fixe côté serveur. Tu remplis seulement les données.</p>
<form method="post" action="/preview">
  <label>Titre</label>
  <input name="title" value="${escapeHtml(values.title)}" maxlength="200">
  <label>Contenu</label>
  <textarea name="body" maxlength="5000">${escapeHtml(values.body)}</textarea>
  <button type="submit">Aperçu</button>
</form>
${rendered != null ? `<div class="output">${rendered}</div>` : ''}
${PAGE_FOOT}`;
  }

  app.get('/preview', (req, res) => {
    res.type('html').send(previewForm());
  });

  app.post('/preview', (req, res) => {
    const title = String(req.body.title ?? '').slice(0, 200);
    const body = String(req.body.body ?? '').slice(0, 5000);
    // Template constant + données. Aucune entrée n'est compilée comme du code.
    const rendered = ejs.render(FIXED_TEMPLATE, { title, body });
    res.type('html').send(previewForm({ title, body }, rendered));
  });

  // ---- Mode 2 : gabarit libre mais moteur logic-less (Mustache) ----
  function customForm(template = '', rendered) {
    return `${PAGE_HEAD}
<h1>Gabarit libre</h1>
<p class="muted">Moteur logic-less : seules les variables {{title}} et {{body}} sont disponibles. Aucun code n'est exécuté.</p>
<form method="post" action="/preview/custom">
  <label>Gabarit</label>
  <textarea name="template" maxlength="10000">${escapeHtml(template)}</textarea>
  <label>title</label>
  <input name="title" maxlength="200">
  <label>body</label>
  <input name="body" maxlength="5000">
  <button type="submit">Aperçu</button>
</form>
${rendered != null ? `<div class="output">${escapeHtml(rendered)}</div>` : ''}
${PAGE_FOOT}`;
  }

  app.get('/preview/custom', (req, res) => {
    res.type('html').send(customForm());
  });

  app.post('/preview/custom', (req, res) => {
    const template = String(req.body.template ?? '').slice(0, 10000);
    const view = {
      title: String(req.body.title ?? '').slice(0, 200),
      body: String(req.body.body ?? '').slice(0, 5000),
    };
    let rendered;
    try {
      rendered = Mustache.render(template, view);
    } catch (err) {
      return res.status(400).type('html').send(customForm(template, 'Gabarit invalide'));
    }
    res.type('html').send(customForm(template, rendered));
  });

  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  // Par défaut loopback ; mets un reverse proxy (nginx/caddy) devant en prod.
  // En conteneur, HOST=0.0.0.0 est fourni par le Dockerfile/compose.
  const host = process.env.HOST || '127.0.0.1';
  createApp().listen(port, host, () => {
    console.log(`secure preview app listening on http://${host}:${port}`);
  });
}

module.exports = { createApp };
