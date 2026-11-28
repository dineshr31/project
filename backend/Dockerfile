# Stage 1: Build
FROM golang:1.21-alpine AS builder

WORKDIR /build

COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -o /app/server . && \
    CGO_ENABLED=0 GOOS=linux go build -o /app/seed ./cmd/seed

# Stage 2: Run
FROM alpine:latest

RUN apk --no-cache add ca-certificates

COPY --from=builder /app/server /app/server
COPY --from=builder /app/seed /app/seed

EXPOSE 8080

CMD ["/app/server"]
