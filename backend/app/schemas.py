"""Request validation models (pydantic v2)."""

from datetime import datetime
from typing import Optional
from uuid import UUID
from urllib.parse import urlparse

from flask import request
from pydantic import (
    BaseModel,
    StrictBool,
    ConfigDict,
    Field,
    ValidationError,
    field_validator,
    model_validator,
)

from .errors import ApiError

REACTION_EMOJIS = ("👍", "❤️", "😂", "🎉", "🔥", "👀", "😮", "😢")


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class LocationInput(StrictModel):
    name: str
    lat: float = Field(ge=-90, le=90, allow_inf_nan=False)
    lng: float = Field(ge=-180, le=180, allow_inf_nan=False)
    place_id: Optional[str] = None

    @field_validator("name")
    @classmethod
    def _validate_name(cls, value: str) -> str:
        value = value.strip()
        if not 1 <= len(value) <= 200:
            raise ValueError("location.name must be 1-200 characters.")
        return value

    @field_validator("place_id")
    @classmethod
    def _validate_place_id(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        value = value.strip()
        if value == "":
            return None
        if len(value) > 255:
            raise ValueError("location.place_id must be at most 255 characters.")
        return value


class TopicCreate(StrictModel):
    event_name: str
    description: str
    host: str
    society: str
    location: LocationInput

    @field_validator("event_name")
    @classmethod
    def _validate_event_name(cls, value: str) -> str:
        value = value.strip()
        if not 1 <= len(value) <= 120:
            raise ValueError("event_name must be 1-120 characters.")
        return value

    @field_validator("description")
    @classmethod
    def _validate_description(cls, value: str) -> str:
        value = value.strip()
        if not 1 <= len(value) <= 5000:
            raise ValueError("description must be 1-5000 characters.")
        return value

    @field_validator("host")
    @classmethod
    def _validate_host(cls, value: str) -> str:
        value = value.strip()
        if not 1 <= len(value) <= 120:
            raise ValueError("host must be 1-120 characters.")
        return value

    @field_validator("society")
    @classmethod
    def _validate_society(cls, value: str) -> str:
        value = value.strip()
        if not 1 <= len(value) <= 120:
            raise ValueError("society must be 1-120 characters.")
        return value


class ProfileUpdate(StrictModel):
    display_name: Optional[str] = None
    avatar_url: Optional[str] = None
    bio: Optional[str] = None

    @field_validator("display_name")
    @classmethod
    def _validate_display_name(cls, value: Optional[str]) -> str:
        if value is None:
            raise ValueError("display_name cannot be null.")
        value = value.strip()
        if not 1 <= len(value) <= 80:
            raise ValueError("display_name must be 1-80 characters.")
        return value

    @field_validator("avatar_url")
    @classmethod
    def _validate_avatar_url(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        value = value.strip()
        if value == "":
            return None
        if len(value) > 500:
            raise ValueError("avatar_url must be at most 500 characters.")
        if any(ch.isspace() for ch in value):
            raise ValueError("avatar_url must be a valid http(s) URL.")
        parsed = urlparse(value)
        if parsed.scheme.lower() != "https" or not parsed.netloc:
            raise ValueError("avatar_url must be a valid https URL.")
        return value

    @field_validator("bio")
    @classmethod
    def _validate_bio(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        value = value.strip()
        if len(value) > 300:
            raise ValueError("bio must be at most 300 characters.")
        return value

    @model_validator(mode="after")
    def _require_at_least_one_field(self):
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided.")
        return self


class AdminLogin(StrictModel):
    password: str

    @field_validator("password", mode="before")
    @classmethod
    def _validate_password(cls, value):
        if not isinstance(value, str):
            raise ValueError("password must be a string.")
        if not value.strip():
            raise ValueError("password must not be empty.")
        if len(value) > 200:
            raise ValueError("password must be at most 200 characters.")
        return value


class AdminUsersQuery(BaseModel):
    model_config = ConfigDict(extra="ignore")

    limit: int = Field(default=20, ge=1, le=50)
    offset: int = Field(default=0, ge=0)
    q: Optional[str] = None

    @field_validator("q", mode="before")
    @classmethod
    def _validate_q(cls, value):
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError("q must be a string.")
        value = value.strip()
        if value == "":
            return None
        if len(value) > 100:
            raise ValueError("q must be at most 100 characters.")
        return value


class AdminProfileUpdate(StrictModel):
    display_name: Optional[str] = None
    avatar_url: Optional[str] = None
    bio: Optional[str] = None
    is_verified: Optional[bool] = None
    reputation: Optional[int] = None

    @field_validator("display_name", mode="before")
    @classmethod
    def _validate_display_name(cls, value):
        if value is None:
            raise ValueError("display_name cannot be null.")
        if not isinstance(value, str):
            raise ValueError("display_name must be a string.")
        value = value.strip()
        if not 1 <= len(value) <= 80:
            raise ValueError("display_name must be 1-80 characters.")
        return value

    @field_validator("avatar_url", mode="before")
    @classmethod
    def _validate_avatar_url(cls, value):
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError("avatar_url must be a string or null.")
        value = value.strip()
        if value == "":
            return None
        if len(value) > 500:
            raise ValueError("avatar_url must be at most 500 characters.")
        if any(ch.isspace() for ch in value):
            raise ValueError("avatar_url must be a valid http(s) URL.")
        parsed = urlparse(value)
        if parsed.scheme.lower() != "https" or not parsed.netloc:
            raise ValueError("avatar_url must be a valid https URL.")
        return value

    @field_validator("bio", mode="before")
    @classmethod
    def _validate_bio(cls, value):
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError("bio must be a string or null.")
        value = value.strip()
        if len(value) > 300:
            raise ValueError("bio must be at most 300 characters.")
        return value or None

    @field_validator("is_verified", mode="before")
    @classmethod
    def _validate_is_verified(cls, value):
        if type(value) is not bool:
            raise ValueError("is_verified must be a boolean.")
        return value

    @field_validator("reputation", mode="before")
    @classmethod
    def _validate_reputation(cls, value):
        if type(value) is not int:
            raise ValueError("reputation must be an integer between 0 and 1000000.")
        if not 0 <= value <= 1000000:
            raise ValueError("reputation must be between 0 and 1000000.")
        return value

    @model_validator(mode="after")
    def _require_at_least_one_field(self):
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided.")
        return self


class CommentCreate(StrictModel):
    body: str

    @field_validator("body")
    @classmethod
    def _validate_body(cls, value: str) -> str:
        value = value.strip()
        if not 1 <= len(value) <= 2000:
            raise ValueError("body must be 1-2000 characters.")
        return value


class LocationRequestCreate(StrictModel):
    target_user_id: UUID


class LocationShareApproval(StrictModel):
    lat: float = Field(strict=True, ge=-90, le=90, allow_inf_nan=False)
    lng: float = Field(strict=True, ge=-180, le=180, allow_inf_nan=False)


class PaginationParams(BaseModel):
    model_config = ConfigDict(extra="ignore")

    limit: int = Field(default=20, ge=1, le=50)
    offset: int = Field(default=0, ge=0)


def _first_validation_message(error: ValidationError) -> str:
    errors = error.errors()
    if not errors:
        return "Validation failed."
    first = errors[0]
    location = ".".join(str(part) for part in first.get("loc", ()))
    message = first.get("msg", "Invalid value.")
    return f"{location}: {message}" if location else message


def validate_model(model_cls, data):
    try:
        return model_cls.model_validate(data)
    except ValidationError as exc:
        raise ApiError("validation_error", _first_validation_message(exc), 422) from exc


def parse_json_object() -> dict:
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ApiError(
            "bad_request", "Request body must be a valid JSON object.", 400
        )
    return data


def parse_body(model_cls):
    return validate_model(model_cls, parse_json_object())


def parse_query(model_cls):
    return validate_model(model_cls, request.args.to_dict())


def validate_reaction_emoji(emoji: str) -> str:
    if emoji not in REACTION_EMOJIS:
        raise ApiError(
            "validation_error",
            "emoji: Must be one of the allowed reaction emojis.",
            422,
        )
    return emoji


class LocationSessionCreate(StrictModel):
    duration_minutes: int = Field(default=30, ge=5, le=120)


class LocationHeartbeat(StrictModel):
    session_id: UUID
    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)
    accuracy_m: float = Field(ge=0, le=10000, allow_inf_nan=False)
    captured_at: Optional[datetime] = None

    @field_validator("captured_at")
    @classmethod
    def _captured_at_must_have_timezone(cls, value: Optional[datetime]):
        if value is not None and value.tzinfo is None:
            raise ValueError("captured_at must include a timezone.")
        return value


class LocationPreferenceUpdate(StrictModel):
    heatmap_opt_in: Optional[StrictBool] = None
    global_map_opt_in: Optional[StrictBool] = None

    @model_validator(mode="after")
    def _require_at_least_one_preference(self):
        if not self.model_fields_set or any(
            getattr(self, field) is None for field in self.model_fields_set
        ):
            raise ValueError("At least one location preference must be provided.")
        return self
