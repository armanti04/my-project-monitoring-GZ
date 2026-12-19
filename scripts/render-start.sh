#!/usr/bin/env bash
# Запуск на Render: свежая база с демо-данными, фоновый обработчик и сайт в одном контейнере.
set -euo pipefail
mkdir -p data
npx prisma db push --skip-generate
npx tsx prisma/seed.ts
npx tsx src/worker/index.ts &
exec npx next start -p "${PORT:-3000}"
