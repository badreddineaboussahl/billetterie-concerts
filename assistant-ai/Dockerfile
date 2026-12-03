FROM python:3.12-slim

WORKDIR /app

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    GRPC_BIND=0.0.0.0:50051

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY *.py ./
COPY donnees ./donnees


EXPOSE 50051

CMD ["sh", "-c", "python ingestion.py && exec python server.py"]