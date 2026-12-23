# ---- build ----
FROM golang:1.27-alpine AS build
WORKDIR /src
ENV CGO_ENABLED=0 GOTOOLCHAIN=local
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN go build -trimpath -ldflags="-s -w" -o /out/server ./cmd/server

# ---- run ----
# 셸도 패키지 관리자도 없는 최소 이미지. healthcheck 는 서버 바이너리의 healthcheck 명령으로 한다.
FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/server /app/server
EXPOSE 8080
# Go 가 쓸 메모리 목표치. 컨테이너 상한(mem_limit)보다 넉넉히 낮게 둔다.
ENV GOMEMLIMIT=96MiB
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 CMD ["/app/server", "healthcheck"]
ENTRYPOINT ["/app/server"]
