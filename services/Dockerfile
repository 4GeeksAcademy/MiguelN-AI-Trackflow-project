FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
WORKDIR /app

RUN pip install --no-cache-dir uv

COPY requirements.txt pyproject.toml ./
RUN uv pip install --system -r requirements.txt
# The tokenizers py-readability-metrics needs for the RFP intake metrics, in a
# directory NLTK searches by default.
RUN python -m nltk.downloader -d /usr/local/share/nltk_data punkt punkt_tab

COPY services ./services
COPY scripts ./scripts
COPY packages/shared ./packages/shared
COPY data/__init__.py ./data/__init__.py
COPY data/pipelines ./data/pipelines
COPY data/process ./data/process
# The customer orders the agent's harness checks (SEC-114, AGENT_ORDERS_PATH).
COPY data/raw/incidents-trackflow.csv ./data/raw/incidents-trackflow.csv
# The MCP server (the `mcp` Compose service runs it from this same image).
COPY mcps ./mcps
RUN uv pip install --system --no-deps --editable .

# Run as an unprivileged account, never root (OWASP A02:2025). /app/var is the
# only folder it writes: the TinyDB file, the SQLite stores, RFP uploads and the
# MCP audit log (a named volume in docker-compose.yml). A volume created by an
# older, root-run image keeps root as owner; fix it once with
#   docker compose run --rm --user root api chown -R app:app /app/var
RUN useradd --system --uid 10001 --user-group --no-create-home --home-dir /app/var \
        --shell /usr/sbin/nologin app \
    && install -d -o app -g app -m 0750 /app/var
USER app

EXPOSE 8000
CMD ["uvicorn", "services.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload", "--reload-dir", "/app/services", "--reload-dir", "/app/packages/shared/trackflow_shared"]