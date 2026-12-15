# תמונת ייצור: Node + דפדפן Chromium (להגשה אוטומטית) + Tesseract עם עברית (OCR)
FROM mcr.microsoft.com/playwright:v1.63.0-noble

RUN apt-get update \
 && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-heb tesseract-ocr-eng postgresql-client \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

COPY . .
RUN npm run build

ENV NODE_ENV=production PORT=3000 STORAGE_DIR=/data/storage
EXPOSE 3000
# מחילים מיגרציות בכל הפעלה (בטוח להרצה חוזרת), ואז מפעילים את השרת
CMD ["sh", "-c", "mkdir -p \"$STORAGE_DIR\" && npm run db:migrate && npx next start -H 0.0.0.0 -p ${PORT:-3000}"]
