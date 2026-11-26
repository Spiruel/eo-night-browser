FROM node:22-alpine
WORKDIR /app
COPY package.json server.mjs worker.js ./
USER node
CMD ["node", "server.mjs"]
