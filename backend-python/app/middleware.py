import time
from collections import defaultdict
from fastapi import Request, Response, status
from starlette.middleware.base import BaseHTTPMiddleware
import logging

logger = logging.getLogger("founderhq")

class RateLimitMiddleware(BaseHTTPMiddleware):
    def __init__(self, app, max_requests: int = 100, window_seconds: int = 60):
        super().__init__(app)
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self.requests = defaultdict(list)
        # Endpoint specific limits
        self.endpoint_limits = {
            "/api/v1/auth/login": (5, 60),      # 5 requests per 60s
            "/api/v1/auth/register": (3, 60),   # 3 requests per 60s
            "/server/api/v1/auth/login": (5, 60),
            "/server/api/v1/auth/register": (3, 60),
        }

    async def dispatch(self, request: Request, call_next) -> Response:
        client_ip = request.client.host if request.client else "unknown"
        path = request.url.path
        now = time.time()

        # Determine limit for this path
        limit, window = self.max_requests, self.window_seconds
        for prefix, (custom_limit, custom_window) in self.endpoint_limits.items():
            if path.startswith(prefix):
                limit, window = custom_limit, custom_window
                break

        key = f"{client_ip}:{path}"
        
        # Clean up old timestamps
        self.requests[key] = [t for t in self.requests[key] if now - t < window]

        if len(self.requests[key]) >= limit:
            logger.warning(f"Rate limit exceeded for IP: {client_ip} on path: {path}")
            return Response(
                content='{"detail": "Too many requests. Please try again later."}',
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                media_type="application/json"
            )

        self.requests[key].append(now)
        return await call_next(request)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next) -> Response:
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["X-XSS-Protection"] = "1; mode=block"
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        response.headers["Content-Security-Policy"] = "default-src 'self'; frame-ancestors 'none'"
        return response
