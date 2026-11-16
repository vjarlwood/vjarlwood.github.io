# Durcissement — fermer la chaîne SSTI → RCE → privesc Docker → flag root

Ce dossier corrige la chaîne d'attaque suivante :

1. SSTI EJS sur `POST /preview` (`ejs.render(req.body.template)`) → exécution de code.
2. RCE : `process.mainModule.require("child_process").execSync(...)`.
3. Privilege escalation : l'utilisateur applicatif (`diana`) est dans le groupe `docker`
   → `docker run -v /:/host ...` = lecture/écriture de tout l'hôte en root.
4. Lecture de `/root/root.txt`.

> ⚠️ N'applique ceci qu'à **tes propres systèmes** ou à une cible pour laquelle tu es
> explicitement mandaté. Ne réutilise pas ces techniques contre une machine tierce.

---

## 1. Cause racine — la SSTI (priorité absolue)

**Ne jamais compiler un template fourni par l'utilisateur.** EJS n'est pas sandboxé :
un template EJS *est* du JavaScript exécuté côté serveur.

- ❌ `ejs.render(req.body.template)`
- ✅ Template **fixe** côté serveur + l'utilisateur ne fournit que des **données**
  (voir `POST /preview` dans `server.js`).
- ✅ Si l'utilisateur doit écrire un gabarit, utiliser un moteur **logic-less**
  (Mustache/Handlebars strict) qui n'exécute aucun code
  (voir `POST /preview/custom`).

Les tests (`npm test`) vérifient que `<%= 7*7 %>`, `process.version`,
`child_process.execSync("id")`, etc. ne s'exécutent plus.

## 2. Supprimer la privesc Docker

Appartenir au groupe `docker` ≈ être root.

```bash
sudo gpasswd -d diana docker      # retirer l'utilisateur du groupe docker
id diana                          # vérifier
```

- L'app web ne doit JAMAIS tourner sous un compte ayant accès à `/var/run/docker.sock`.
- Si Docker est nécessaire : passer en **Docker rootless**
  (`dockerd-rootless-setuptool.sh install`).
- Ne jamais monter `docker.sock` dans un conteneur exposé.

## 3. Compte de service isolé

```bash
sudo useradd --system --no-create-home --shell /usr/sbin/nologin appsvc
```

Lancer l'app sous `appsvc` (pas un compte humain, pas root).

### Unit systemd durcie (`/etc/systemd/system/preview.service`)

```ini
[Service]
User=appsvc
Group=appsvc
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=/var/lib/preview
CapabilityBoundingSet=
SystemCallFilter=@system-service
```

## 4. Exposition réseau

- Ne pas exposer le port 3000 directement : reverse proxy (nginx/caddy) en TLS,
  ne publier que le 443.
- Bind de l'app sur `127.0.0.1` (déjà le défaut dans `server.js`).
- Rate limiting + WAF sur `/preview`.
- Egress filtering : un serveur web n'a pas à lancer `docker run` ni à sortir
  vers Internet arbitrairement.

## 5. Détection & hygiène

- Logguer/alerter sur les `POST /preview` contenant `<%`, `process`, `require`,
  `child_process`.
- Toute valeur secrète déjà lue (ex. `root.txt`) est compromise : la **changer**.

---

## Lancer l'exemple

```bash
cd secure-preview-example
npm install
npm test      # prouve que la SSTI est neutralisée
npm start     # http://127.0.0.1:3000
```
