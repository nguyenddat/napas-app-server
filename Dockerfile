FROM ghcr.io/astral-sh/uv:latest AS uv
FROM docker.io/library/python:3.12-slim-bookworm
COPY --from=uv /uv /bin/uv
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 PYTHONUNBUFFERED=1 PYTHONFAULTHANDLER=1
COPY pyproject.toml uv.lock ./
COPY database ./database
COPY services ./services
RUN uv sync --locked --all-packages --group database --no-dev \
    && useradd --create-home --uid 10001 napas
USER 10001
ENV PATH=/app/.venv/bin:$PATH
