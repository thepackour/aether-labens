# ---- build ----
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
# nginx 가 그대로 보낼 압축본을 만들어 둔다(gzip_static)
RUN find dist -type f \( -name '*.js' -o -name '*.css' -o -name '*.svg' -o -name '*.html' \) -exec gzip -9 -k {} +

# ---- run ----
FROM nginx:1.29-alpine
# nginx 공식 이미지는 templates 안의 ${VAR} 를 시작할 때 환경 변수로 바꿔 준다
ENV BACKEND_URL=http://backend:8080
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
