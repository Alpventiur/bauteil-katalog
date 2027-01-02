# Zwei Abbilder aus einer Datei: die Anwendung (ohne weitere Angabe) und die Einrichtung der Datenbank (--target einrichtung).
# PostgreSQL läuft getrennt. Gebaut und ausgerollt wird beides in .github/workflows/ci.yml.
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci
COPY . .
# Der Schlüssel gilt nur für diesen Bauschritt. Den echten bekommt der Container beim Start.
RUN NEXT_OUTPUT=standalone BETTER_AUTH_SECRET=nur-fuer-den-bauschritt-0123456789 npm run build

FROM build AS einrichtung
USER node
CMD ["node", "scripts/setup.ts"]

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3210 HOSTNAME=0.0.0.0
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
USER node
EXPOSE 3210
CMD ["node", "server.js"]
