"""
AWS S3 Presigned POST Service for Community Media Uploads.

Offloads binary file uploads/downloads from the FastAPI server to S3.
Clients upload directly to S3 using presigned POST (form-based uploads).
Presigned POST uses multipart/form-data which is a "simple" request —
NO CORS preflight (OPTIONS) is triggered, avoiding CORS issues entirely.
"""

import os
import uuid
import boto3
from botocore.config import Config
from botocore.exceptions import ClientError
from app.env_loader import load_project_env

# Load .env from backend-python and repo root without stopping at partial local .env files
load_project_env(__file__)

AWS_ACCESS_KEY = os.getenv("AWS_ACCESS_KEY", "").strip()
AWS_SECRET_KEY = os.getenv("AWS_ACCESS_SECRETE_KEY", "").strip()
AWS_S3_BUCKET = os.getenv("AWS_S3_BUCKET", "ounderhq-community-uploads-954712210364-us-east-1-an").strip()
AWS_S3_REGION = os.getenv("AWS_S3_REGION", "us-east-1").strip()

PRESIGNED_URL_EXPIRY = 600  # 10 minutes
MAX_FILE_SIZE = 50 * 1024 * 1024  # 50 MB

# Allowed content types for upload validation
ALLOWED_IMAGE_TYPES = {
    "image/jpeg", "image/png", "image/gif", "image/webp", "image/svg+xml",
}
ALLOWED_FILE_TYPES = {
    "application/pdf",
    "text/csv",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",  # xlsx
    "application/vnd.ms-excel",  # xls
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",  # docx
    "application/zip",
    "text/plain",
    "video/mp4",
    "video/webm",
    "video/quicktime",
}

ALL_ALLOWED_TYPES = ALLOWED_IMAGE_TYPES | ALLOWED_FILE_TYPES


def _get_s3_client():
    """Create and return a boto3 S3 client."""
    return boto3.client(
        "s3",
        region_name=AWS_S3_REGION,
        aws_access_key_id=AWS_ACCESS_KEY,
        aws_secret_access_key=AWS_SECRET_KEY,
        endpoint_url=f"https://s3.{AWS_S3_REGION}.amazonaws.com",
        config=Config(signature_version="s3v4"),
    )


def generate_presigned_post_data(
    file_name: str,
    content_type: str,
    folder: str = "community",
) -> dict:
    """
    Generate a presigned POST for direct browser-to-S3 form upload.
    
    Unlike presigned PUT URLs, presigned POST uses multipart/form-data
    which is a "simple" HTTP request — browsers do NOT send a CORS
    preflight (OPTIONS) request, completely bypassing CORS issues.

    Returns:
        {
            "url": "https://...",             # S3 endpoint to POST to
            "fields": { ... },                # Form fields to include in the POST
            "object_key": "community/...",    # S3 object key
            "public_url": "https://...",      # Permanent public URL for the object
        }
    """
    # Generate unique object key preserving file extension
    if not AWS_ACCESS_KEY or not AWS_SECRET_KEY:
        raise RuntimeError("AWS S3 credentials are not configured in environment.")

    ext = os.path.splitext(file_name)[1].lower() if "." in file_name else ""
    object_key = f"{folder}/{uuid.uuid4()}{ext}"

    s3 = _get_s3_client()

    presigned_post = s3.generate_presigned_post(
        Bucket=AWS_S3_BUCKET,
        Key=object_key,
        Fields={
            "Content-Type": content_type,
        },
        Conditions=[
            {"Content-Type": content_type},
            ["content-length-range", 1, MAX_FILE_SIZE],
        ],
        ExpiresIn=PRESIGNED_URL_EXPIRY,
    )

    # Public URL for reading the object
    public_url = f"https://{AWS_S3_BUCKET}.s3.{AWS_S3_REGION}.amazonaws.com/{object_key}"

    return {
        "url": presigned_post["url"],
        "fields": presigned_post["fields"],
        "object_key": object_key,
        "public_url": public_url,
    }


def delete_object(object_key: str) -> bool:
    """
    Delete an object from S3 by its key.
    Returns True if successful, False otherwise.
    """
    if not object_key:
        return False

    try:
        s3 = _get_s3_client()
        s3.delete_object(Bucket=AWS_S3_BUCKET, Key=object_key)
        return True
    except ClientError as e:
        print(f"S3 delete error for key '{object_key}': {e}")
        return False


def extract_object_key_from_url(url: str) -> str:
    """
    Extract the S3 object key from a full S3 public URL.
    e.g. "https://bucket.s3.region.amazonaws.com/community/abc.png" → "community/abc.png"
    """
    if not url:
        return ""

    # Handle virtual-hosted-style URLs
    prefix = f"https://{AWS_S3_BUCKET}.s3.{AWS_S3_REGION}.amazonaws.com/"
    if url.startswith(prefix):
        return url[len(prefix):]

    # Handle path-style URLs
    prefix_alt = f"https://s3.{AWS_S3_REGION}.amazonaws.com/{AWS_S3_BUCKET}/"
    if url.startswith(prefix_alt):
        return url[len(prefix_alt):]

    # If it's already just a key (e.g. "community/uuid.png"), return as-is
    if url.startswith("community/"):
        return url

    return ""


def generate_presigned_put_url(
    file_name: str,
    content_type: str,
    folder: str = "fundraise",
    bucket: str = AWS_S3_BUCKET,
    expires_in: int = PRESIGNED_URL_EXPIRY,
) -> dict:
    """
    Generate a presigned PUT URL for uploading a file directly to S3.
    Matches the response interface expected by the client.
    """
    # Check if S3 credentials are configured; if not, use simulation mode
    if not AWS_ACCESS_KEY or not AWS_SECRET_KEY:
        mock_id = uuid.uuid4().hex[:8]
        safe_filename = file_name.replace(" ", "_")
        mock_path = f"{folder}/{mock_id}_{safe_filename}"
        print(f"🔸 [MOCK S3] Presigned PUT URL generated for: {mock_path}")
        return {
            "upload_url": f"/uploads/fundraise/{mock_id}_{safe_filename}",
            "public_url": f"/uploads/fundraise/{mock_id}_{safe_filename}",
            "object_key": mock_path,
            "simulated": True,
        }

    # Generate unique object key preserving file extension
    if not AWS_ACCESS_KEY or not AWS_SECRET_KEY:
        raise RuntimeError("AWS S3 credentials are not configured in environment.")

    ext = os.path.splitext(file_name)[1].lower() if "." in file_name else ""
    object_key = f"{folder}/{uuid.uuid4()}{ext}"

    try:
        s3 = _get_s3_client()
        upload_url = s3.generate_presigned_url(
            ClientMethod="put_object",
            Params={
                "Bucket": bucket,
                "Key": object_key,
                "ContentType": content_type,
            },
            ExpiresIn=expires_in,
        )
        public_url = f"https://{bucket}.s3.{AWS_S3_REGION}.amazonaws.com/{object_key}"
        return {
            "upload_url": upload_url,
            "public_url": public_url,
            "object_key": object_key,
            "simulated": False,
        }
    except Exception as e:
        print(f"❌ Failed to generate presigned PUT URL: {e}")
        # Fallback to simulation/mock
        mock_id = uuid.uuid4().hex[:8]
        safe_filename = file_name.replace(" ", "_")
        mock_path = f"{folder}/{mock_id}_{safe_filename}"
        return {
            "upload_url": f"/uploads/fundraise/{mock_id}_{safe_filename}",
            "public_url": f"/uploads/fundraise/{mock_id}_{safe_filename}",
            "object_key": mock_path,
            "simulated": True,
        }
