FROM ruby:4.0.10-slim-bookworm AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends build-essential && rm -rf /var/lib/apt/lists/*
COPY Gemfile Gemfile.lock ./
RUN bundle config set without test && bundle config set frozen true && bundle install

FROM ruby:4.0.10-slim-bookworm
WORKDIR /app
RUN useradd --create-home --uid 1000 app
COPY --from=build /usr/local/bundle /usr/local/bundle
COPY --chown=app:app app.rb config.ru ./
COPY --chown=app:app config ./config
COPY --chown=app:app public ./public
COPY --chown=app:app Gemfile Gemfile.lock ./
USER app
ENV RACK_ENV=production APP_ENV=production HOST=0.0.0.0 PORT=5140 BUNDLE_WITHOUT=test BUNDLE_FROZEN=true
EXPOSE 5140
CMD ["bundle", "exec", "puma", "-C", "config/puma.rb"]
