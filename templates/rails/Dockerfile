FROM ruby:4.0.10-slim-bookworm AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends build-essential libyaml-dev && rm -rf /var/lib/apt/lists/*
COPY Gemfile Gemfile.lock ./
RUN bundle config set without test && bundle config set frozen true && bundle install

FROM ruby:4.0.10-slim-bookworm
WORKDIR /app
RUN useradd --create-home --uid 1000 app
COPY --from=build /usr/local/bundle /usr/local/bundle
COPY --chown=app:app Gemfile Gemfile.lock config.ru ./
COPY --chown=app:app app ./app
COPY --chown=app:app lib ./lib
COPY --chown=app:app config ./config
COPY --chown=app:app public ./public
USER app
ENV RAILS_ENV=production RACK_ENV=production HOST=0.0.0.0 PORT=5141 BUNDLE_WITHOUT=test BUNDLE_FROZEN=true
EXPOSE 5141
CMD ["bundle", "exec", "puma", "-C", "config/puma.rb"]
