FROM node:22-alpine
WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY backend/ ./
COPY frontend/ /app/frontend/
EXPOSE 3001
USER node
CMD ["node", "server.js"]
