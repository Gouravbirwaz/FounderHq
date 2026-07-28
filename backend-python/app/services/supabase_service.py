"""
Supabase Storage integration for FounderHQ.

Handles file uploads for pitch decks, financial documents, and other
fundraise application documents. Files are stored in Supabase Storage
(never on the application server, as per security requirements).
"""

import os
import uuid
from datetime import datetime

SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_SERVICE_KEY = os.getenv("SUPABASE_SERVICE_KEY", "")
FUNDRAISE_BUCKET = "fundraise-documents"

_supabase_client = None


def _get_client():
    global _supabase_client
    if _supabase_client is None and SUPABASE_URL and SUPABASE_SERVICE_KEY:
        try:
            from supabase import create_client
            _supabase_client = create_client(SUPABASE_URL, SUPABASE_SERVICE_KEY)
            print("✅ Supabase client initialized successfully.")
        except Exception as e:
            print(f"❌ Failed to initialize Supabase client: {e}")
    return _supabase_client


async def generate_upload_url(
    user_id: str,
    filename: str,
    category: str = "pitch_deck",
    bucket: str = FUNDRAISE_BUCKET,
) -> dict:
    """
    Generate a file path and return upload instructions.
    Files are organized: {user_id}/{category}/{timestamp}_{filename}
    
    In production, this would create a signed upload URL.
    For now, returns the target path for client-side upload.
    """
    timestamp = int(datetime.utcnow().timestamp())
    safe_filename = filename.replace(" ", "_")
    file_path = f"{user_id}/{category}/{timestamp}_{safe_filename}"
    
    client = _get_client()
    if client:
        try:
            # Create signed URL for upload
            result = client.storage.from_(bucket).create_signed_upload_url(file_path)
            return {
                "upload_url": result.get("signedURL", ""),
                "file_path": file_path,
                "public_url": f"{SUPABASE_URL}/storage/v1/object/public/{bucket}/{file_path}",
                "simulated": False,
            }
        except Exception as e:
            print(f"❌ Failed to create signed upload URL: {e}")

    # Simulation mode — return a mock URL
    mock_id = uuid.uuid4().hex[:8]
    print(f"🔸 [MOCK SUPABASE] Upload URL generated for: {file_path}")
    return {
        "upload_url": f"/uploads/fundraise/{mock_id}_{safe_filename}",
        "file_path": file_path,
        "public_url": f"/uploads/fundraise/{mock_id}_{safe_filename}",
        "simulated": True,
    }


async def get_public_url(file_path: str) -> str:
    """Get the public URL for a stored file."""
    client = _get_client()
    if client:
        try:
            result = client.storage.from_(FUNDRAISE_BUCKET).get_public_url(file_path)
            return result
        except Exception as e:
            print(f"❌ Failed to get public URL: {e}")
    
    return f"/uploads/fundraise/{file_path.split('/')[-1]}"
