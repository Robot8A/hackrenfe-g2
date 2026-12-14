# API de ocupación (Grupo 2). Se acopla al MOTIS de motis/docker-compose.yml.
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY api/ api/
COPY alternativas/ alternativas/
COPY web/ web/
COPY generar_ocupacion.py ./
COPY config/ config/
COPY fuentes/ fuentes/
ENV G2_DATA=/data OCUPACION_DATA=/data/ocupacion RED_CACHE=/tmp/red MOTIS_URL=http://motis:8080
EXPOSE 8000
CMD ["uvicorn", "api.app:app", "--host", "0.0.0.0", "--port", "8000"]
