FROM node:22-bookworm-slim

# LibreOffice - чтение DOC/RTF; Tesseract - языковые данные rus/kaz для распознавания сканов без доступа к сети.
RUN apt-get update \
 && apt-get install -y --no-install-recommends libreoffice-writer-nogui tesseract-ocr-rus tesseract-ocr-kaz openssl ca-certificates fonts-dejavu-core \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npx prisma generate && NEXT_TELEMETRY_DISABLED=1 npm run build

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    SOFFICE_PATH=soffice \
    TESSDATA_DIR=/usr/share/tesseract-ocr/5/tessdata

EXPOSE 3000
CMD ["sh", "-c", "npx prisma db push --skip-generate && npx tsx prisma/seed.ts && npx next start -p 3000"]
