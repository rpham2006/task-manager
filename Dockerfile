# Stage 1: build the website
FROM node:24-slim AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: the API, serving the built website
FROM python:3.12-slim
WORKDIR /app
COPY backend/requirements.txt ./backend/
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend/app ./backend/app
COPY backend/migrations ./backend/migrations
COPY backend/alembic.ini ./backend/
COPY --from=web /web/dist ./frontend/dist
RUN useradd --create-home appuser && chown -R appuser /app
USER appuser
WORKDIR /app/backend
ENV FRONTEND_DIR=/app/frontend/dist
EXPOSE 8000
# DATABASE_URL must be set by the host. Never bake it into the image.
CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8000"]
