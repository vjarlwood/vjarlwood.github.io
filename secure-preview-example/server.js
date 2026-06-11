'use strict';

/*
 * Référence sécurisée pour un endpoint "Template Preview".
 *
 * Contexte : la version vulnérable faisait `ejs.render(req.body.template)`,
 * c.-à-d. qu'elle COMPILAIT du code fourni par l'utilisateur. EJS n'est pas
 * un moteur sandboxé : un template = du JavaScript exécuté côté serveur.
 * Résultat : SSTI -> RCE (process.mainModule.require('child_process')...).
 *
 * Règle d'or : l'utilisateur fournit des DONNÉES, jamais le TEMPLATE.
 *
 * Ce fichier expose DEUX modes sûrs :
 *   - POST /preview        : template FIXE côté serveur, l'utilisateur ne
 *                            remplit que des variables autorisées (EJS, sûr
 *                            car le template n'est pas contrôlé par le client).
 *   - POST /preview/custom : l'utilisateur peut écrire un "template", mais via
 *                            un moteur logic-less (Mustache) qui n'exécute
 *                            AUCUN code. La sortie est renvoyée en text/plain.
 */

const express = require('express');
const ejs = require('ejs');
const Mustache = require('mustache');

function createApp() {
  const app = express();

  app.use(express.urlencoded({ extended: false, limit: '32kb' }));
  app.use(express.json({ limit: '32kb' }));

  // En-têtes de sécurité minimaux.
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    next();
  });

  // Template FIXE, contrôlé par le serveur. Jamais issu de la requête.
  const FIXED_TEMPLATE = '<h1><%= title %></h1>\n<p><%= body %></p>';

  app.post('/preview', (req, res) => {
    const title = String(req.body.title ?? '').slice(0, 200);
    const body = String(req.body.body ?? '').slice(0, 5000);

    // ejs.render reçoit un template constant + des DONNÉES échappées par EJS.
    // Aucune entrée utilisateur n'est compilée comme du code.
    const html = ejs.render(FIXED_TEMPLATE, { title, body });

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  });

  // Si tu veux VRAIMENT laisser l'utilisateur écrire un gabarit, utilise un
  // moteur logic-less. Mustache ne fait que de la substitution {{var}} ; il
  // n'a accès ni à `process`, ni à `require`, ni à du code arbitraire.
  app.post('/preview/custom', (req, res) => {
    const template = String(req.body.template ?? '').slice(0, 10000);

    // Le contexte n'expose QUE les variables que tu autorises explicitement.
    const allowedView = {
      title: String(req.body.title ?? '').slice(0, 200),
      body: String(req.body.body ?? '').slice(0, 5000),
    };

    let output;
    try {
      output = Mustache.render(template, allowedView);
    } catch (err) {
      return res.status(400).type('text/plain').send('Invalid template');
    }

    // text/plain : on évite aussi l'injection HTML/XSS dans l'aperçu.
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(output);
  });

  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  // Bind sur loopback : place un reverse proxy (nginx/caddy) devant en prod.
  const host = process.env.HOST || '127.0.0.1';
  createApp().listen(port, host, () => {
    console.log(`secure preview app listening on http://${host}:${port}`);
  });
}

module.exports = { createApp };
