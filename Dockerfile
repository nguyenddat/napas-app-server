FROM ghcr.io/astral-sh/uv:latest AS uv
FROM docker.io/library/python:3.12-slim-bookworm AS build
COPY --from=uv /uv /bin/uv
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates git \
    && rm -rf /var/lib/apt/lists/*
COPY pyproject.toml uv.lock ./
COPY services ./services
RUN uv sync --locked --all-packages --no-dev

FROM docker.io/library/python:3.12-slim-bookworm
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONFAULTHANDLER=1 PYTHONPATH=/app PATH=/app/.venv/bin:$PATH
COPY --from=build --chown=10001:10001 /app /app
RUN useradd --create-home --uid 10001 napas
USER 10001
