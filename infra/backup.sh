#!/usr/bin/env bash
set -euo pipefail

TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_DIR="/var/backups/kours"
FILE_PATH="${BACKUP_DIR}/kours_${TIMESTAMP}.sql.gz.gpg"

mkdir -p "${BACKUP_DIR}"

docker exec kours-postgres pg_dump -U "${POSTGRES_USER:-kours}" "${POSTGRES_DB:-kours_db}" \
  | gzip \
  | gpg --batch --yes --passphrase "${BACKUP_PASSPHRASE}" --symmetric --cipher-algo AES256 -o "${FILE_PATH}"

find "${BACKUP_DIR}" -type f -name "*.gpg" -mtime +30 -delete
echo "Sauvegarde chiffrée terminée : ${FILE_PATH}"
