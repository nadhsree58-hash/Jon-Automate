FROM mcr.microsoft.com/playwright:v1.49.0-jammy

WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev

COPY . .
RUN mkdir -p data sessions uploads logs

ENV NODE_ENV=production
ENV PORT=3000
ENV HEADLESS=true
ENV DRY_RUN=true

EXPOSE 3000
CMD ["npm", "start"]
