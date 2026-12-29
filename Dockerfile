FROM node:22-alpine

# Install OpenSSL explicitly for SHA key & HMAC-SHA256 generation
RUN apk add --no-cache openssl

WORKDIR /app

COPY package*.json ./
RUN npm install --omit=dev

COPY src ./src

ENV NODE_ENV=production
ENV PORT=5000

# Backend runs on a private Docker network; not published to the host
EXPOSE 5000

USER node

CMD ["node", "src/server.js"]

