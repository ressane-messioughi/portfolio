#!/bin/sh
# Sauvegarde la base de dev et les uploads dans backups/AAAA-MM-JJ_HHMM
set -e
cd "$(dirname "$0")/.."
B="backups/$(date +%Y-%m-%d_%H%M)"
mkdir -p "$B"
sqlite3 server/data/portfolio.db ".backup '$B/portfolio.db'"
cp -R server/uploads "$B/uploads"
[ -d server/data/voice ] && cp -R server/data/voice "$B/voice"
echo "Sauvegarde : $B"
