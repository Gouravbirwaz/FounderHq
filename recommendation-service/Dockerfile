FROM python:3.10-slim

# Install system dependencies needed for compiling psycopg2 and C++ modules
RUN apk add --no-cache gcc g++ musl-dev postgresql-dev || \
    (apt-get update && apt-get install -y --no-install-recommends gcc g++ libpq-dev && rm -rf /var/lib/apt/lists/*)

WORKDIR /app

# Copy dependency specifications and install packages
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# Copy application files
COPY . .

# Set environment defaults
ENV PORT=8003
ENV HOSTNAME="0.0.0.0"

EXPOSE 8003

# Run service
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8003"]
