# Déploiement de l'app Template Preview sécurisée

Cette app remplace la version vulnérable (SSTI EJS → RCE). Tu n'as plus besoin
du JS d'origine : tout est ici. Choisis **une** des deux méthodes.

> ⚠️ N'applique ceci qu'à **ton** serveur. Et avant tout : sur l'hôte compromis,
> traite le système comme compromis (voir section « Après compromission »).

## Option A — Docker (recommandé)

```bash
cd secure-preview-example
docker compose up -d --build
# L'app écoute sur 127.0.0.1:3000 ; mets nginx devant (voir deploy/nginx.conf).
curl -s localhost:3000/preview | head
```

Le compose :
- tourne en **user non-root**, `read_only`, `cap_drop: ALL`, `no-new-privileges`,
- **ne monte pas** `docker.sock`,
- n'expose le port que sur `127.0.0.1`.

## Option B — systemd (sans Docker)

```bash
# 1) compte de service sans privilège (PAS dans le groupe docker)
sudo useradd --system --no-create-home --shell /usr/sbin/nologin appsvc

# 2) déployer le code + deps de prod
sudo mkdir -p /opt/preview
sudo cp server.js package.json package-lock.json /opt/preview/
cd /opt/preview && sudo npm ci --omit=dev
sudo chown -R appsvc:appsvc /opt/preview

# 3) installer l'unit durcie
sudo cp /chemin/secure-preview-example/deploy/preview.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now preview
systemctl status preview
```

## Reverse proxy + TLS (les deux options)

```bash
sudo cp deploy/nginx.conf /etc/nginx/sites-available/preview
sudo ln -s /etc/nginx/sites-available/preview /etc/nginx/sites-enabled/
# obtenir un certificat (ex. certbot), ajuster server_name + chemins certs
sudo nginx -t && sudo systemctl reload nginx
```

Ne publie jamais le port 3000 sur Internet : seul nginx (443) est exposé.

## Vérifier que la SSTI est bien fermée

```bash
cd secure-preview-example && npm install && npm test   # 4/4 attendu

# test manuel : ces payloads ne doivent PLUS s'exécuter
curl -s -X POST localhost:3000/preview --data-urlencode 'body=<%= 7*7 %>' | grep -c 49   # -> 0
curl -s -X POST localhost:3000/preview --data-urlencode 'body=<%= process.version %>'    # pas de version
```

## Après compromission (hôte déjà exploité)

Un attaquant ayant eu du RCE root via Docker, considère l'hôte comme compromis :

1. **Rotation de tous les secrets/clés** présents sur la machine (le contenu de
   `root.txt` et toute clé SSH/API lue est à révoquer).
2. **Retirer la privesc Docker** : `sudo gpasswd -d diana docker`.
3. **Réinitialiser les comptes** : mots de passe, clés SSH `authorized_keys`,
   chercher des comptes/cron/services ajoutés.
4. Idéalement : **reconstruire l'hôte à neuf** et redéployer cette app propre.
5. Mettre en place la détection (logs des `POST /preview` contenant `<%`,
   `process`, `require`, `child_process`).
