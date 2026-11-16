# Image durcie : utilisateur non-root, pas d'accès au socket Docker.
FROM node:18-slim

# Crée un répertoire de travail dédié.
WORKDIR /app

# Installe seulement les dépendances de prod, de façon reproductible.
COPY package*.json ./
RUN npm ci --omit=dev || npm install --omit=dev

# Copie le code applicatif.
COPY server.js ./

# IMPORTANT : ne JAMAIS tourner en root, et surtout ne pas monter
# /var/run/docker.sock dans ce conteneur (sinon = root sur l'hôte).
USER node

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000

EXPOSE 3000

CMD ["node", "server.js"]
