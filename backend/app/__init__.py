"""Flask application factory for the Campus Heatmap API."""

from flask import Flask, request
from flask_cors import CORS

from .blueprints.admin import bp as admin_bp
from .blueprints.engagement import bp as engagement_bp
from .blueprints.events import bp as events_bp
from .blueprints.forum import bp as forum_bp
from .blueprints.health import bp as health_bp
from .blueprints.location import bp as location_bp
from .blueprints.me import bp as me_bp
from .blueprints.societies import bp as societies_bp
from .config import load_config, resolve_web_origins
from .errors import register_error_handlers
from .extensions import limiter
from .supabase import close_client


def create_app(test_config=None):
    app = Flask(__name__)
    app.config.from_mapping(load_config())

    if test_config is not None:
        app.config.update(test_config)

    if app.config.get("TESTING"):
        # Ensure the JSON 500 envelope works under the test client too.
        app.config.setdefault("PROPAGATE_EXCEPTIONS", False)
        if not test_config or "RATELIMIT_ENABLED" not in test_config:
            app.config["RATELIMIT_ENABLED"] = False

    web_origins = resolve_web_origins(app.config.get("WEB_ORIGIN"))
    app.config["WEB_ORIGINS"] = web_origins
    app.config["WEB_ORIGIN"] = web_origins[0]
    CORS(
        app,
        resources={
            r"/api/*": {
                "origins": web_origins,
                "methods": ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
                "allow_headers": ["Authorization", "Content-Type", "X-Admin-Token"],
            }
        },
        supports_credentials=False,
    )

    limiter.init_app(app)
    register_error_handlers(app)

    app.register_blueprint(health_bp)
    app.register_blueprint(location_bp)
    app.register_blueprint(me_bp)
    app.register_blueprint(forum_bp)
    app.register_blueprint(events_bp)
    app.register_blueprint(engagement_bp)
    app.register_blueprint(societies_bp)
    app.register_blueprint(admin_bp)

    @app.after_request
    def _no_store_private_api(response):
        path = request.path
        if (
            path.startswith("/api/admin")
            or path == "/api/me"
            or path.startswith("/api/me/")
        ):
            response.headers["Cache-Control"] = "no-store"
            response.headers["Pragma"] = "no-cache"
        return response

    @app.teardown_appcontext
    def _teardown_supabase_client(exc):
        close_client()

    return app
