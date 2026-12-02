FROM nginx:1.30.8-alpine
RUN rm -f /etc/nginx/conf.d/default.conf && rm -rf /usr/share/nginx/html/*
COPY config/nginx.conf.template /etc/nginx/templates/nginx.conf.template
COPY public/ /usr/share/nginx/html/
COPY --chmod=755 scripts/start.sh /usr/local/bin/start-site
USER nginx
ENV HOST=0.0.0.0 PORT=5190
EXPOSE 5190
ENTRYPOINT ["/usr/local/bin/start-site"]
