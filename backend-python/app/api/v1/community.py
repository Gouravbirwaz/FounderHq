from fastapi import APIRouter, HTTPException, Depends, status, Form
from pydantic import BaseModel
from typing import List, Optional
from app.models.community import CommunityPost, CommunityComment
from beanie import PydanticObjectId
from app.models.user import User
from app.models.schemas import PostResponse, CommentCreate, CommentResponse
from app.auth import get_current_user
from app.services.s3_service import (
    generate_presigned_post_data,
    delete_object,
    extract_object_key_from_url,
    ALL_ALLOWED_TYPES,
    ALLOWED_IMAGE_TYPES,
)
from datetime import datetime
import os

router = APIRouter(prefix="/community", tags=["community"])


# ─── Presigned POST Request Schema ────────────────────────────────────────────
class UploadURLRequest(BaseModel):
    file_name: str
    content_type: str
    file_type: str = "file"  # "image" or "file"


# ─── Upload Presigned POST Endpoint ──────────────────────────────────────────
@router.post("/upload-url")
async def get_upload_url(
    body: UploadURLRequest,
    current_user: User = Depends(get_current_user),
):
    """
    Generate a presigned POST for direct browser-to-S3 form upload.
    Returns a URL and form fields. The client POSTs a multipart/form-data
    request (which is a 'simple' request — no CORS preflight needed).
    """
    if body.content_type not in ALL_ALLOWED_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Content type '{body.content_type}' is not allowed. "
                   f"Allowed types: images (jpg, png, gif, webp), "
                   f"files (pdf, csv, xlsx, docx, mp4, webm, zip, txt).",
        )

    result = generate_presigned_post_data(
        file_name=body.file_name,
        content_type=body.content_type,
        folder="community",
    )

    return {
        "url": result["url"],
        "fields": result["fields"],
        "object_key": result["object_key"],
        "public_url": result["public_url"],
    }


# ─── Get All Posts ─────────────────────────────────────────────────────────────
@router.get("/", response_model=List[PostResponse])
async def get_posts(current_user: User = Depends(get_current_user)):
    posts = await CommunityPost.find_all().sort("-timestamp").to_list()
    
    response = []
    for p in posts:
        response.append(PostResponse(
            id=str(p.id),
            author_id=p.author_id,
            author_name=p.author_name,
            author_role=p.author_role,
            content=p.content,
            timestamp=p.timestamp,
            likes_count=len(p.likes),
            has_liked=str(current_user.id) in p.likes,
            comments_count=p.comments_count,
            tags=p.tags,
            has_image=p.has_image,
            image_alt=p.image_alt,
            image_url=p.image_url,
            has_video=p.has_video,
            video_url=p.video_url,
            has_file=p.has_file,
            file_name=p.file_name,
            file_url=p.file_url,
        ))
    return response


# ─── Create Post (S3 presigned URL flow) ───────────────────────────────────────
@router.post("/", response_model=PostResponse)
async def create_post(
    content: str = Form(...),
    tags: str = Form("[]"),
    image_key: Optional[str] = Form(None),
    image_name: Optional[str] = Form(None),
    video_key: Optional[str] = Form(None),
    video_name: Optional[str] = Form(None),
    file_key: Optional[str] = Form(None),
    file_name_field: Optional[str] = Form(None),
    current_user: User = Depends(get_current_user),
):
    """
    Create a community post. Media files are already uploaded to S3 by the client
    using presigned URLs from /upload-url. This endpoint only stores the S3 keys.
    """
    import json
    try:
        tags_list = json.loads(tags)
    except:
        tags_list = []

    has_image = False
    image_url = None
    image_alt = None

    if image_key:
        from app.services.s3_service import AWS_S3_BUCKET, AWS_S3_REGION
        has_image = True
        image_url = f"https://{AWS_S3_BUCKET}.s3.{AWS_S3_REGION}.amazonaws.com/{image_key}"
        image_alt = image_name or image_key.split("/")[-1]

    has_video = False
    video_url = None

    if video_key:
        from app.services.s3_service import AWS_S3_BUCKET, AWS_S3_REGION
        has_video = True
        video_url = f"https://{AWS_S3_BUCKET}.s3.{AWS_S3_REGION}.amazonaws.com/{video_key}"

    has_file = False
    file_url = None
    file_name = None

    if file_key:
        from app.services.s3_service import AWS_S3_BUCKET, AWS_S3_REGION
        has_file = True
        file_url = f"https://{AWS_S3_BUCKET}.s3.{AWS_S3_REGION}.amazonaws.com/{file_key}"
        file_name = file_name_field or file_key.split("/")[-1]

    post = CommunityPost(
        author_id=str(current_user.id),
        author_name=current_user.name,
        author_role=current_user.role,
        content=content,
        tags=tags_list,
        has_image=has_image,
        image_alt=image_alt,
        image_url=image_url,
        has_video=has_video,
        video_url=video_url,
        has_file=has_file,
        file_name=file_name,
        file_url=file_url,
    )
    await post.insert()
    
    return PostResponse(
        id=str(post.id),
        author_id=post.author_id,
        author_name=post.author_name,
        author_role=post.author_role,
        content=post.content,
        timestamp=post.timestamp,
        likes_count=0,
        has_liked=False,
        comments_count=0,
        tags=post.tags,
        has_image=post.has_image,
        image_alt=post.image_alt,
        image_url=post.image_url,
        has_video=post.has_video,
        video_url=post.video_url,
        has_file=post.has_file,
        file_name=post.file_name,
        file_url=post.file_url,
    )


# ─── Like / Unlike ────────────────────────────────────────────────────────────
@router.post("/{post_id}/like")
async def like_post(post_id: str, current_user: User = Depends(get_current_user)):
    post = await CommunityPost.get(post_id)
    if not post:
        raise HTTPException(status_code=404, detail="Post not found")
    
    uid = str(current_user.id)
    if uid in post.likes:
        post.likes.remove(uid)
    else:
        post.likes.append(uid)
    
    await post.save()
    return {"likes_count": len(post.likes), "has_liked": uid in post.likes}


# ─── Get Comments ──────────────────────────────────────────────────────────────
@router.get("/{post_id}/comments", response_model=List[CommentResponse])
async def get_comments(post_id: str, current_user: User = Depends(get_current_user)):
    comments = await CommunityComment.find(CommunityComment.post_id == post_id).sort("timestamp").to_list()
    return [CommentResponse(
        id=str(c.id),
        post_id=c.post_id,
        author_id=c.author_id,
        author_name=c.author_name,
        author_role=c.author_role,
        content=c.content,
        timestamp=c.timestamp
    ) for c in comments]


# ─── Create Comment ────────────────────────────────────────────────────────────
@router.post("/{post_id}/comments", response_model=CommentResponse)
async def create_comment(post_id: str, body: CommentCreate, current_user: User = Depends(get_current_user)):
    post = await CommunityPost.get(post_id)
    if not post:
        raise HTTPException(status_code=404, detail="Post not found")
    
    comment = CommunityComment(
        post_id=post_id,
        author_id=str(current_user.id),
        author_name=current_user.name,
        author_role=current_user.role,
        content=body.content
    )
    await comment.insert()
    
    # Increment comment count
    post.comments_count += 1
    await post.save()
    
    return CommentResponse(
        id=str(comment.id),
        post_id=comment.post_id,
        author_id=comment.author_id,
        author_name=comment.author_name,
        author_role=comment.author_role,
        content=comment.content,
        timestamp=comment.timestamp
    )


# ─── Delete Post ───────────────────────────────────────────────────────────────
@router.delete("/{post_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_post(post_id: str, current_user: User = Depends(get_current_user)):
    # Attempt to find the post using explicit PydanticObjectId conversion
    try:
        if PydanticObjectId.is_valid(post_id):
            post = await CommunityPost.get(PydanticObjectId(post_id))
        else:
            post = await CommunityPost.get(post_id) # Fallback for custom string IDs
    except Exception:
        post = await CommunityPost.get(post_id)

    if not post:
        raise HTTPException(status_code=404, detail="Post not found")
    
    if post.author_id != str(current_user.id):
        raise HTTPException(status_code=403, detail="Not authorized to delete this post")
    
    # Delete associated comments
    await CommunityComment.find(CommunityComment.post_id == post_id).delete()
    
    # Delete media files from S3 if they exist
    if post.has_image and post.image_url:
        object_key = extract_object_key_from_url(post.image_url)
        if object_key:
            try:
                delete_object(object_key)
            except Exception as e:
                print(f"Error removing image from S3: {e}")

    if getattr(post, 'has_video', False) and getattr(post, 'video_url', None):
        object_key = extract_object_key_from_url(post.video_url)
        if object_key:
            try:
                delete_object(object_key)
            except Exception as e:
                print(f"Error removing video from S3: {e}")
                
    if post.has_file and post.file_url:
        object_key = extract_object_key_from_url(post.file_url)
        if object_key:
            try:
                delete_object(object_key)
            except Exception as e:
                print(f"Error removing file from S3: {e}")

    await post.delete()
    return None
