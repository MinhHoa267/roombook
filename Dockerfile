# Tầng 1: build giao diện React ra file tĩnh
FROM node:22-alpine AS client
WORKDIR /build
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# Tầng 2: image chạy thật, chỉ có server + thư viện cần thiết + file tĩnh đã build
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev
COPY server/src ./src
COPY server/migrations ./migrations
# Nginx trên VPS lấy thư mục này ra để serve, app không tự serve file tĩnh.
COPY --from=client /build/dist ./public
# Để gần cuối vì mỗi commit một giá trị khác, đặt sớm sẽ làm mất cache các bước trên.
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION
USER node
EXPOSE 5000
CMD ["node", "src/index.js"]
