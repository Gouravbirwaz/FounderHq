FROM python:3.12-slim

WORKDIR /app

COPY backend-python/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY backend-python/app ./app
COPY fundraising-service/main.py ./main.py

ENV PYTHONPATH=/app
EXPOSE 8007

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8007"]
