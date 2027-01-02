#!/usr/bin/env bash
# Rollt eine Umgebung in einem Wegwerf-Cluster aus und fragt sie ab: bash deploy/test/ausrollen.sh staging
set -euo pipefail
umgebung=$1
k="kubectl -n katalog-$umgebung"

kubectl create namespace "katalog-$umgebung"
$k apply -f deploy/test/postgres.yaml
$k rollout status deployment/postgres --timeout=180s

export DATABASE_ADMIN_URL=postgres://postgres:nur-fuer-die-ci@postgres:5432/postgres
KATALOG_SCHLUESSEL=$(openssl rand -hex 32)
export KATALOG_SCHLUESSEL
$k create secret generic katalog-app --from-env-file=<(node scripts/cluster-env.ts app http://localhost:3210)
$k create secret generic katalog-einrichtung --from-env-file=<(node scripts/cluster-env.ts setup)

kubectl apply -k "deploy/$umgebung"
if ! { $k wait --for=condition=complete job/katalog-einrichtung --timeout=180s && $k rollout status deployment/katalog --timeout=180s; }; then
  $k get pods
  $k logs --selector teil=einrichtung --tail=40 || true
  $k logs --selector teil=anwendung --tail=40 || true
  exit 1
fi

$k port-forward service/katalog 3210:80 >/dev/null &
trap 'kill %1' EXIT
curl --silent --fail --retry 15 --retry-delay 1 --retry-all-errors http://localhost:3210/api/bereit
# Ein Gast sieht genau die 48 freigegebenen der 60 Bauteile, die Trennung greift also auch hier.
anzahl=$(curl --silent --fail 'http://localhost:3210/api/v1/bauteile?limit=50' | node -pe 'JSON.parse(require("node:fs").readFileSync(0)).length')
echo " $umgebung: $anzahl Bauteile für Gäste sichtbar"
test "$anzahl" = 48
# Der Anschluss für Agenten ist da, und ohne Zugang lässt er niemanden herein.
anschluss=$(curl --silent --output /dev/null --write-out '%{http_code}' --request POST http://localhost:3210/mcp)
echo " $umgebung: Anschluss für Agenten ohne Zugang: $anschluss"
test "$anschluss" = 401
