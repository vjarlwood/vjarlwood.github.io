#!/usr/bin/env bash
#
# Durcissement rapide d'un hôte exploité via SSTI EJS -> RCE -> groupe docker.
#
# À LANCER UNIQUEMENT SUR TA PROPRE MACHINE, en root (ou sudo), via un accès
# légitime (ex. console de ton hébergeur). Ce script NE pirate rien : il
# applique des correctifs défensifs en local.
#
# Usage :
#   sudo bash harden.sh [utilisateur_applicatif]
#   (par défaut l'utilisateur applicatif = "diana")
#
set -euo pipefail

APP_USER="${1:-diana}"

log() { printf '\n\033[1;32m[+] %s\033[0m\n' "$*"; }
warn() { printf '\n\033[1;33m[!] %s\033[0m\n' "$*"; }

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Lance ce script en root (sudo)." >&2
  exit 1
fi

# 1) Couper la privesc : retirer l'utilisateur applicatif du groupe docker.
if id -nG "$APP_USER" 2>/dev/null | tr ' ' '\n' | grep -qx docker; then
  log "Retrait de '$APP_USER' du groupe docker (privesc = root)."
  gpasswd -d "$APP_USER" docker || deluser "$APP_USER" docker || true
else
  log "'$APP_USER' n'est pas dans le groupe docker (ou n'existe pas) — OK."
fi

# 2) Verrouiller l'accès au socket docker (pas de lecture/écriture hors root).
if [[ -S /var/run/docker.sock ]]; then
  log "Restriction des permissions de /var/run/docker.sock (root only)."
  chmod 660 /var/run/docker.sock || true
fi

# 3) Lister les comptes ayant encore accès à docker (à vérifier à la main).
warn "Comptes encore dans le groupe docker (à auditer) :"
getent group docker || echo "  (groupe docker inexistant)"

# 4) Mettre à jour le système.
log "Mise à jour des paquets."
if command -v apt-get >/dev/null; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y && apt-get upgrade -y
elif command -v dnf >/dev/null; then
  dnf upgrade -y
fi

# 5) Pare-feu : n'autoriser que SSH + HTTP/HTTPS (le port 3000 reste interne).
if command -v ufw >/dev/null; then
  log "Configuration UFW (SSH + 80/443 ; 3000 NON exposé)."
  ufw --force reset
  ufw default deny incoming
  ufw default allow outgoing
  ufw allow 22/tcp
  ufw allow 80/tcp
  ufw allow 443/tcp
  ufw --force enable
  ufw status verbose
else
  warn "ufw absent : configure ton pare-feu (n'expose pas le port 3000)."
fi

# 6) Durcir SSH : pas de root login, clés uniquement.
SSHD=/etc/ssh/sshd_config
if [[ -f "$SSHD" ]]; then
  log "Durcissement SSH (PermitRootLogin no, PasswordAuthentication no)."
  cp "$SSHD" "${SSHD}.bak.$(date +%s)"
  sed -i 's/^#\?PermitRootLogin.*/PermitRootLogin no/' "$SSHD"
  sed -i 's/^#\?PasswordAuthentication.*/PasswordAuthentication no/' "$SSHD"
  grep -q '^PermitRootLogin no' "$SSHD" || echo 'PermitRootLogin no' >> "$SSHD"
  grep -q '^PasswordAuthentication no' "$SSHD" || echo 'PasswordAuthentication no' >> "$SSHD"
  warn "Assure-toi d'avoir une clé SSH valide AVANT de relancer sshd :"
  echo "    systemctl restart ssh || systemctl restart sshd"
fi

cat <<'EOF'

================ À FAIRE MANUELLEMENT (important) ================
L'hôte a subi un RCE root : traite-le comme COMPROMIS.

  1. Rotation de TOUS les secrets/clés présents (le contenu de root.txt,
     clés SSH, tokens API lus par l'attaquant).
  2. Réinitialise les mots de passe et vérifie ~/.ssh/authorized_keys
     de chaque compte (cherche des clés ajoutées).
  3. Cherche persistances : crontab -l (tous users), /etc/cron.*,
     services systemd inconnus, comptes ajoutés (getent passwd).
  4. Idéalement : RECONSTRUIS l'hôte à neuf, puis redéploie l'app propre
     (voir DEPLOY.md) — c'est la seule garantie après compromission root.
  5. Remplace l'app vulnérable par la version corrigée de ce dépôt
     (plus de ejs.render sur l'entrée utilisateur).
=================================================================
EOF

log "Durcissement de base terminé."
