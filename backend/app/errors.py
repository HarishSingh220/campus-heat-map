"""API error type and JSON error handlers."""

from flask import jsonify
from werkzeug.exceptions import HTTPException


class ApiError(Exception):
    """An expected API failure that serializes to the standard error envelope."""

    def __init__(self, code: str, message: str, status: int = 400):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


_DEFAULT_HTTP_ERRORS = {
    400: ("bad_request", "Malformed request."),
    401: ("unauthorized", "Authentication required."),
    403: ("forbidden", "You do not have permission to perform this action."),
    404: ("not_found", "Resource not found."),
    405: ("method_not_allowed", "Method not allowed."),
    415: ("bad_request", "Unsupported media type."),
    422: ("validation_error", "Validation failed."),
    429: ("rate_limited", "Rate limit exceeded. Please try again later."),
    500: ("internal_error", "An unexpected error occurred."),
    503: ("service_unavailable", "Service unavailable."),
}


def api_error_response(code: str, message: str, status: int):
    response = jsonify({"error": {"code": code, "message": message}})
    response.status_code = status
    return response


def register_error_handlers(app) -> None:
    @app.errorhandler(ApiError)
    def handle_api_error(error: ApiError):
        return api_error_response(error.code, error.message, error.status)

    @app.errorhandler(HTTPException)
    def handle_http_exception(error: HTTPException):
        status = error.code or 500
        code, message = _DEFAULT_HTTP_ERRORS.get(
            status, ("http_error", "Request failed.")
        )
        response = api_error_response(code, message, status)
        for header, value in error.get_headers():
            if header.lower() not in ("content-type", "content-length"):
                response.headers.setdefault(header, value)
        return response

    @app.errorhandler(Exception)
    def handle_unexpected_exception(error: Exception):
        # Do not log exception messages or request data: they can contain tokens
        # or location coordinates.
        app.logger.error("Unhandled error type=%s", type(error).__name__)
        return api_error_response(
            "internal_error", "An unexpected error occurred.", 500
        )
