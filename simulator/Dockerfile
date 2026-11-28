FROM golang:1.21-alpine AS builder
WORKDIR /build
COPY go.mod ./
COPY main.go ./
RUN CGO_ENABLED=0 GOOS=linux go build -o /app/simulator .

FROM alpine:latest
RUN apk --no-cache add ca-certificates
COPY --from=builder /app/simulator /app/simulator
CMD ["/app/simulator"]
