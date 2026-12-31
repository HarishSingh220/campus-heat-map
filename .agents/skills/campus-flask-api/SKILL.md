---
name: campus-flask-api
description: Flask structure, Supabase token verification and endpoint conventions for this app. Use for any backend work.
---

# Flask API

## Layout
```
api/app/__init__.py      create_app()
api/app/auth.py          require_user decorator
api/app/blueprints/      location.py, friends.py, heatmap.py
api/app/schemas.py       pydantic models
api/tests/
```

## Auth
```python
from functools import wraps
import os, jwt
from flask import request, g, abort

URL = os.environ["SUPABASE_URL"]
jwks = jwt.PyJWKClient(f"{URL}/auth/v1/.well-known/jwks.json")

def require_user(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        scheme, _, token = request.headers.get("Authorization", "").partition(" ")
        if scheme != "Bearer" or not token:
            abort(401)
        try:
            key = jwks.get_signing_key_from_jwt(token).key
            claims = jwt.decode(token, key, algorithms=["ES256", "RS256"],
                                audience="authenticated", issuer=f"{URL}/auth/v1")
        except jwt.PyJWTError:
            abort(401)
        g.user_id, g.token = claims["sub"], token
        return view(*args, **kwargs)
    return wrapped
```
This needs `pyjwt[crypto]` and asymmetric JWT signing keys. A project still on the legacy HS256 secret should switch in the Supabase dashboard.

## Database access
Create a client per request with the publishable key, then `client.postgrest.auth(g.token)`, so RLS applies. Use the secret key only for `heatmap_cells()` and cleanup jobs.

## Endpoints
- `POST /api/location` (validate ranges, campus boundary, accuracy under 100m)
- `PUT /api/sharing`
- `GET /api/friends`, `POST /api/friends/requests`, `POST /api/friends/requests/<id>/accept`
- `GET /api/heatmap`

## Conventions
Errors are `{"error": {"code": "...", "message": "..."}}`. Validate with pydantic. Allow CORS only for the web origin. Rate limit with Flask-Limiter. Serve with gunicorn, never the debug server, in production.
