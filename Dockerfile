FROM python:3.11-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 ORT_THREADS=2
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
COPY server/requirements.txt ./
RUN pip install --no-cache-dir --only-binary=:all: -r requirements.txt
COPY server/api.py server/api.py
COPY public/models/detector.onnx public/models/rec.onnx public/models/dict.txt public/models/
USER 10001
CMD ["sh","-c","exec python -m uvicorn server.api:app --host 0.0.0.0 --port ${PORT:-8000} --limit-concurrency 16 --no-access-log"]
