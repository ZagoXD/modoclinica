FROM node:24-alpine

ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

# As dependências de desenvolvimento (Storybook, Vitest, MSW) saem depois do build.
RUN npm run build && npm prune --omit=dev

EXPOSE 3000

CMD ["npm", "run", "start", "--", "--hostname", "0.0.0.0"]
