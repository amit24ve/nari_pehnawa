import time
import json
import asyncio
import logging
from functools import wraps
from typing import Optional, Dict, Tuple, Any, List, Set
from fastapi import Request, Response
from fastapi.responses import JSONResponse
from fastapi.encoders import jsonable_encoder

logger = logging.getLogger("api_cache")
logger.setLevel(logging.INFO)

# Global in-memory cache store
# Key: request_path_with_query_params
# Value: (cached_data, expiry_timestamp)
_cache_store: Dict[str, Tuple[Any, float]] = {}
_cache_version: int = int(time.time() * 1000)
_cache_subscribers: Set[Tuple[asyncio.AbstractEventLoop, asyncio.Queue]] = set()


def get_cache_version() -> int:
    return _cache_version


def subscribe_cache_events() -> Tuple[asyncio.AbstractEventLoop, asyncio.Queue]:
    loop = asyncio.get_running_loop()
    q: asyncio.Queue = asyncio.Queue(maxsize=32)
    entry = (loop, q)
    _cache_subscribers.add(entry)
    return entry


def unsubscribe_cache_events(entry: Tuple[asyncio.AbstractEventLoop, asyncio.Queue]):
    _cache_subscribers.discard(entry)


def clear_api_cache(scopes: Optional[List[str]] = None):
    """
    Invalidate cached API responses (targeted by scope prefixes or full clear)
    and broadcast a real-time cache invalidation event to connected storefronts.
    """
    global _cache_version
    if not scopes:
        _cache_store.clear()
    else:
        norm_scopes = [f"/{s.strip('/')}" for s in scopes if s]
        keys_to_delete = [
            k for k in list(_cache_store.keys())
            if any(k.startswith(prefix) for prefix in norm_scopes)
        ]
        for k in keys_to_delete:
            _cache_store.pop(k, None)

    _cache_version = int(time.time() * 1000)
    payload = json.dumps({"version": _cache_version, "scopes": scopes or ["all"]})
    for loop, q in list(_cache_subscribers):
        try:
            def _put(queue=q, msg=payload):
                if queue.full():
                    try:
                        queue.get_nowait()
                    except Exception:
                        pass
                queue.put_nowait(msg)
            loop.call_soon_threadsafe(_put)
        except Exception:
            pass
    logger.info("API Cache cleared (scopes=%s, version=%s)", scopes or ["all"], _cache_version)

def cache_response(expire_seconds: int = 300):
    """
    Decorator to cache FastAPI GET responses in-memory.
    Bypasses caching if Authorization header is present (e.g. admin requests)
    or if it's not a GET request.
    """
    def decorator(func):
        @wraps(func)
        async def wrapper(*args, **kwargs):
            # Try to find Request parameter in kwargs or args
            request: Optional[Request] = kwargs.get("request")
            if not request:
                for arg in args:
                    if isinstance(arg, Request):
                        request = arg
                        break
            
            # If request not present or not GET, skip cache
            if not request or request.method != "GET":
                if asyncio.iscoroutinefunction(func):
                    return await func(*args, **kwargs)
                return func(*args, **kwargs)
                
            # If authorization header is present (admin or customer logged-in state), skip cache to serve fresh data
            if "authorization" in request.headers:
                if asyncio.iscoroutinefunction(func):
                    return await func(*args, **kwargs)
                return func(*args, **kwargs)
                
            # Create a unique cache key based on the URL path and query parameters
            cache_key = f"{request.url.path}?{request.url.query}"
            
            # Check if cache hit and not expired
            now = time.time()
            if cache_key in _cache_store:
                cached_data, expiry = _cache_store[cache_key]
                if now < expiry:
                    logger.debug("Cache hit for: %s", cache_key)
                    headers = {
                        "X-Cache": "HIT",
                        "X-Cache-Version": str(_cache_version),
                        "Cache-Control": "public, max-age=30, stale-while-revalidate=60",
                    }
                    return JSONResponse(content=cached_data, headers=headers)
            
            # Execute the original endpoint function
            if asyncio.iscoroutinefunction(func):
                result = await func(*args, **kwargs)
            else:
                result = func(*args, **kwargs)
            
            # If the result is a standard dict, list, or Pydantic model response
            # we cache it. If it's a direct Response object, we cache its content if possible.
            try:
                serializable_data = None
                if isinstance(result, Response):
                    # We don't cache direct non-JSON responses
                    return result
                elif hasattr(result, "model_dump"):
                    # Pydantic v2
                    serializable_data = result.model_dump()
                elif hasattr(result, "dict"):
                    # Pydantic v1
                    serializable_data = result.dict()
                elif isinstance(result, (dict, list)):
                    serializable_data = result
                else:
                    # Let FastAPI handle serialization or fallback
                    serializable_data = result
                
                # Cache the JSON-serializable data
                if serializable_data is not None:
                    encoded_data = jsonable_encoder(serializable_data)
                    _cache_store[cache_key] = (encoded_data, now + expire_seconds)
                    logger.debug("Cached response for: %s", cache_key)
            except Exception as e:
                logger.warning("Failed to cache response for %s: %s", cache_key, e)
                
            return result
        return wrapper
    return decorator
