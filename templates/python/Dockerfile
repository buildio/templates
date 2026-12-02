FROM python:3.15.2-slim-bookworm
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 HOST=0.0.0.0 PORT=5150
COPY requirements.txt ./
RUN python -m pip install --no-deps -r requirements.txt && python -m pip check && useradd --create-home --uid 1000 app
COPY --chown=app:app app.py gunicorn.conf.py ./
COPY --chown=app:app public ./public
USER app
EXPOSE 5150
CMD ["gunicorn", "--config", "gunicorn.conf.py", "app:app"]
