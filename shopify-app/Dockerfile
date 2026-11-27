# Byg fra repoets rod, fordi regnemotoren ligger uden for appen:
#   docker build -f shopify-app/Dockerfile -t reel-fortjeneste .
FROM node:24-alpine
RUN apk add --no-cache openssl

WORKDIR /srv
COPY packages/engine ./packages/engine
WORKDIR /srv/shopify-app
COPY shopify-app/package.json shopify-app/package-lock.json ./
RUN npm ci
COPY shopify-app ./
RUN npx prisma generate && npm run build && npm prune --omit=dev && mkdir -p data && chown -R node:node data

ENV NODE_ENV=production PORT=3000
USER node
EXPOSE 3000
# Databasen ligger i /srv/shopify-app/data og skal monteres på et krypteret, sikkerhedskopieret drev.
CMD ["sh", "-c", "npx prisma migrate deploy && npm run start"]
