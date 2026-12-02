FROM golang:1.27.4-bookworm AS build
WORKDIR /app
ENV GOTOOLCHAIN=local
COPY go.mod ./
COPY *.go ./
COPY public ./public
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/server .

FROM debian:bookworm-slim
WORKDIR /app
RUN useradd --create-home --uid 1000 app
COPY --from=build /out/server /usr/local/bin/server
USER app
ENV HOST=0.0.0.0 PORT=5160
EXPOSE 5160
CMD ["/usr/local/bin/server"]
