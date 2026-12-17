FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt requirements-cloud.txt ./
RUN pip install --no-cache-dir -r requirements-cloud.txt
COPY . .
ENV EVENT_DB=/data/events.db
RUN mkdir -p /data && useradd --create-home tracker && chown tracker:tracker /data
USER tracker
EXPOSE 8000
CMD ["python","-m","uvicorn","main:app","--host","0.0.0.0","--port","8000"]
