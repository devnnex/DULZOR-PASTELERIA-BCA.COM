FROM node:24-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY server.cjs push-service.cjs prompt.txt ./
COPY public ./public
RUN mkdir private && chown node:node private
USER node
ENV HOST=0.0.0.0 PORT=4187
CMD ["node","server.cjs"]
