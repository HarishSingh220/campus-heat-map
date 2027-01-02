"""Request validation models (pydantic v2)."""

from datetime import datetime, timezone
from typing import Literal, Optional
from uuid import UUID
from urllib.parse import urlparse
import re
import uuid
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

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

TOPIC_STATUSES = ("draft", "published", "cancelled", "rescheduled", "completed")
RSVP_STATUSES = ("going", "interested", "not_going")
SOCIETY_ROLES = ("owner", "editor", "viewer")
SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _parse_aware_utc(value, field_name: str) -> datetime:
    if not isinstance(value, str):
        raise ValueError(f"{field_name} must be an ISO datetime string.")
    raw = value.strip()
    if not raw:
        raise ValueError(f"{field_name} must be an ISO datetime string.")
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError as exc:
        raise ValueError(
            f"{field_name} must be an ISO datetime with a timezone offset."
        ) from exc
    if parsed.tzinfo is None or parsed.utcoffset() is None:
        raise ValueError(
            f"{field_name} must be an ISO datetime with a timezone offset."
        )
    return parsed.astimezone(timezone.utc)


def _validate_timezone_name(value) -> str:
    if not isinstance(value, str):
        raise ValueError("timezone must be a string.")
    name = value.strip()
    if not 1 <= len(name) <= 64:
        raise ValueError("timezone must be 1-64 characters.")
    try:
        ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError, KeyError) as exc:
        raise ValueError("timezone must be a valid IANA timezone.") from exc
    return name


def _strip_required_text(value, field_name: str, min_len: int, max_len: int) -> str:
    if not isinstance(value, str):
        raise ValueError(f"{field_name} must be a string.")
    value = value.strip()
    if not min_len <= len(value) <= max_len:
        raise ValueError(
            f"{field_name} must be {min_len}-{max_len} characters."
        )
    return value


def _optional_trimmed(value, field_name: str, max_len: int) -> Optional[str]:
    if value is None:
        return None
    if not isinstance(value, str):
        raise ValueError(f"{field_name} must be a string or null.")
    value = value.strip()
    if value == "":
        return None
    if len(value) > max_len:
        raise ValueError(f"{field_name} must be at most {max_len} characters.")
    return value


def _strict_bool(value, field_name: str) -> bool:
    if type(value) is not bool:
        raise ValueError(f"{field_name} must be a boolean.")
    return value


def _optional_capacity(value) -> Optional[int]:
    if value is None:
        return None
    if type(value) is not int:
        raise ValueError("capacity must be an integer between 1 and 10000.")
    if not 1 <= value <= 10000:
        raise ValueError("capacity must be between 1 and 10000.")
    return value


def _optional_uuid(value, field_name: str) -> Optional[uuid.UUID]:
    if value is None:
        return None
    if isinstance(value, uuid.UUID):
        return value
    if not isinstance(value, str):
        raise ValueError(f"{field_name} must be a valid UUID.")
    try:
        return uuid.UUID(value)
    except (ValueError, AttributeError, TypeError) as exc:
        raise ValueError(f"{field_name} must be a valid UUID.") from exc


def _optional_slug(value) -> str:
    if not isinstance(value, str):
        raise ValueError("slug must be a string.")
    slug = value.strip()
    if not 1 <= len(slug) <= 80:
        raise ValueError("slug must be 1-80 characters.")
    if not SLUG_RE.match(slug):
        raise ValueError(
            "slug must use lowercase letters, digits and single hyphens."
        )
    return slug


def _optional_https_url(value, field_name: str) -> Optional[str]:
    if value is None:
        return None
    if not isinstance(value, str):
        raise ValueError(f"{field_name} must be a string or null.")
    value = value.strip()
    if value == "":
        return None
    if len(value) > 500 or any(ch.isspace() for ch in value):
        raise ValueError(f"{field_name} must be a valid https URL.")
    parsed = urlparse(value)
    if not value.startswith("https://") or parsed.scheme.lower() != "https" or not parsed.netloc:
        raise ValueError(f"{field_name} must be a valid https URL.")
    return value


def _optional_email(value) -> Optional[str]:
    if value is None:
        return None
    if not isinstance(value, str):
        raise ValueError("contact_email must be a string or null.")
    value = value.strip()
    if value == "":
        return None
    if len(value) > 254 or not EMAIL_RE.match(value):
        raise ValueError("contact_email must be a valid email address.")
    return value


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


class RecurrenceInput(StrictModel):
    frequency: Literal["weekly"]
    count: int

    @field_validator("count", mode="before")
    @classmethod
    def _validate_count(cls, value):
        if type(value) is not int:
            raise ValueError("count must be an integer between 2 and 12.")
        if not 2 <= value <= 12:
            raise ValueError("count must be between 2 and 12.")
        return value


class TopicCreate(StrictModel):
    event_name: str
    description: str
    host: str
    society: Optional[str] = None
    society_id: Optional[uuid.UUID] = None
    location: LocationInput
    starts_at: datetime
    ends_at: datetime
    all_day: bool = False
    timezone: str = "Asia/Kolkata"
    status: Literal["draft", "published"] = "published"
    capacity: Optional[int] = None
    waitlist_enabled: bool = False
    recurrence: Optional[RecurrenceInput] = None

    @field_validator("event_name")
    @classmethod
    def _validate_event_name(cls, value: str) -> str:
        return _strip_required_text(value, "event_name", 1, 120)

    @field_validator("description")
    @classmethod
    def _validate_description(cls, value: str) -> str:
        return _strip_required_text(value, "description", 1, 5000)

    @field_validator("host")
    @classmethod
    def _validate_host(cls, value: str) -> str:
        return _strip_required_text(value, "host", 1, 120)

    @field_validator("society", mode="before")
    @classmethod
    def _validate_society(cls, value):
        if value is None:
            return None
        return _strip_required_text(value, "society", 1, 120)

    @field_validator("society_id", mode="before")
    @classmethod
    def _validate_society_id(cls, value):
        return _optional_uuid(value, "society_id")

    @field_validator("starts_at", mode="before")
    @classmethod
    def _validate_starts_at(cls, value):
        return _parse_aware_utc(value, "starts_at")

    @field_validator("ends_at", mode="before")
    @classmethod
    def _validate_ends_at(cls, value):
        return _parse_aware_utc(value, "ends_at")

    @field_validator("all_day", mode="before")
    @classmethod
    def _validate_all_day(cls, value):
        return _strict_bool(value, "all_day")

    @field_validator("timezone", mode="before")
    @classmethod
    def _validate_timezone(cls, value):
        return _validate_timezone_name(value)

    @field_validator("capacity", mode="before")
    @classmethod
    def _validate_capacity(cls, value):
        return _optional_capacity(value)

    @field_validator("waitlist_enabled", mode="before")
    @classmethod
    def _validate_waitlist_enabled(cls, value):
        return _strict_bool(value, "waitlist_enabled")

    @model_validator(mode="after")
    def _validate_event(self):
        if self.society_id is None and not self.society:
            raise ValueError("society is required when society_id is not provided.")
        if self.recurrence is not None and self.society_id is None:
            raise ValueError("recurrence is only allowed for society events.")
        if self.ends_at <= self.starts_at:
            raise ValueError("ends_at must be after starts_at.")
        return self


class TopicUpdate(StrictModel):
    event_name: Optional[str] = None
    description: Optional[str] = None
    host: Optional[str] = None
    society: Optional[str] = None
    society_id: Optional[uuid.UUID] = None
    starts_at: Optional[datetime] = None
    ends_at: Optional[datetime] = None
    all_day: Optional[bool] = None
    timezone: Optional[str] = None
    status: Optional[Literal["draft", "published", "cancelled", "rescheduled", "completed"]] = None
    cancelled_reason: Optional[str] = None
    pinned_update: Optional[str] = None
    capacity: Optional[int] = None
    waitlist_enabled: Optional[bool] = None

    @field_validator("event_name", mode="before")
    @classmethod
    def _v_event_name(cls, value):
        return _strip_required_text(value, "event_name", 1, 120)

    @field_validator("description", mode="before")
    @classmethod
    def _v_description(cls, value):
        return _strip_required_text(value, "description", 1, 5000)

    @field_validator("host", mode="before")
    @classmethod
    def _v_host(cls, value):
        return _strip_required_text(value, "host", 1, 120)

    @field_validator("society", mode="before")
    @classmethod
    def _v_society(cls, value):
        return _strip_required_text(value, "society", 1, 120)

    @field_validator("society_id", mode="before")
    @classmethod
    def _v_society_id(cls, value):
        return _optional_uuid(value, "society_id")

    @field_validator("starts_at", mode="before")
    @classmethod
    def _v_starts_at(cls, value):
        return _parse_aware_utc(value, "starts_at")

    @field_validator("ends_at", mode="before")
    @classmethod
    def _v_ends_at(cls, value):
        return _parse_aware_utc(value, "ends_at")

    @field_validator("all_day", mode="before")
    @classmethod
    def _v_all_day(cls, value):
        return _strict_bool(value, "all_day")

    @field_validator("timezone", mode="before")
    @classmethod
    def _v_timezone(cls, value):
        return _validate_timezone_name(value)

    @field_validator("status", mode="before")
    @classmethod
    def _v_status(cls, value):
        if not isinstance(value, str) or value not in TOPIC_STATUSES:
            raise ValueError("status must be one of draft, published, cancelled, rescheduled, completed.")
        return value

    @field_validator("cancelled_reason", mode="before")
    @classmethod
    def _v_cancelled_reason(cls, value):
        return _optional_trimmed(value, "cancelled_reason", 500)

    @field_validator("pinned_update", mode="before")
    @classmethod
    def _v_pinned_update(cls, value):
        return _optional_trimmed(value, "pinned_update", 500)

    @field_validator("capacity", mode="before")
    @classmethod
    def _v_capacity(cls, value):
        return _optional_capacity(value)

    @field_validator("waitlist_enabled", mode="before")
    @classmethod
    def _v_waitlist_enabled(cls, value):
        return _strict_bool(value, "waitlist_enabled")

    @model_validator(mode="after")
    def _require_at_least_one_field(self):
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided.")
        return self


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


class TopicListQuery(BaseModel):
    model_config = ConfigDict(extra="ignore")

    limit: int = Field(default=20, ge=1, le=50)
    offset: int = Field(default=0, ge=0)
    view: Literal["upcoming", "past", "all"] = "all"


class VenueClashesQuery(StrictModel):
    starts_at: datetime
    ends_at: datetime
    lat: float = Field(ge=-90, le=90, allow_inf_nan=False)
    lng: float = Field(ge=-180, le=180, allow_inf_nan=False)
    exclude_id: Optional[uuid.UUID] = None
    location_name: Optional[str] = None

    @field_validator("starts_at", mode="before")
    @classmethod
    def _v_starts_at(cls, value):
        return _parse_aware_utc(value, "starts_at")

    @field_validator("ends_at", mode="before")
    @classmethod
    def _v_ends_at(cls, value):
        return _parse_aware_utc(value, "ends_at")

    @field_validator("exclude_id", mode="before")
    @classmethod
    def _v_exclude_id(cls, value):
        return _optional_uuid(value, "exclude_id")

    @field_validator("location_name", mode="before")
    @classmethod
    def _v_location_name(cls, value):
        return _optional_trimmed(value, "location_name", 200)

    @model_validator(mode="after")
    def _validate_window(self):
        if self.ends_at <= self.starts_at:
            raise ValueError("ends_at must be after starts_at.")
        return self


class RsvpUpdate(StrictModel):
    status: str

    @field_validator("status", mode="before")
    @classmethod
    def _validate_status(cls, value):
        if not isinstance(value, str) or value not in RSVP_STATUSES:
            raise ValueError("Must be one of going, interested or not_going.")
        return value


class SocietyFollowUpdate(StrictModel):
    following: bool

    @field_validator("following", mode="before")
    @classmethod
    def _validate_following(cls, value):
        return _strict_bool(value, "following")


class SocietyClaimCreate(StrictModel):
    message: str

    @field_validator("message", mode="before")
    @classmethod
    def _validate_message(cls, value):
        if not isinstance(value, str):
            raise ValueError("message must be a string.")
        value = value.strip()
        if not 10 <= len(value) <= 1000:
            raise ValueError("message must be 10-1000 characters.")
        return value


class AdminSocietiesQuery(BaseModel):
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


class AdminSocietyCreate(StrictModel):
    name: str
    slug: str
    description: Optional[str] = None
    logo_url: Optional[str] = None
    contact_email: Optional[str] = None
    website_url: Optional[str] = None
    instagram_url: Optional[str] = None
    linkedin_url: Optional[str] = None
    verified: bool = False

    @field_validator("name", mode="before")
    @classmethod
    def _v_name(cls, value):
        return _strip_required_text(value, "name", 1, 120)

    @field_validator("slug", mode="before")
    @classmethod
    def _v_slug(cls, value):
        return _optional_slug(value)

    @field_validator("description", mode="before")
    @classmethod
    def _v_description(cls, value):
        return _optional_trimmed(value, "description", 2000)

    @field_validator("logo_url", mode="before")
    @classmethod
    def _v_logo(cls, value):
        return _optional_https_url(value, "logo_url")

    @field_validator("contact_email", mode="before")
    @classmethod
    def _v_email(cls, value):
        return _optional_email(value)

    @field_validator("website_url", mode="before")
    @classmethod
    def _v_website(cls, value):
        return _optional_https_url(value, "website_url")

    @field_validator("instagram_url", mode="before")
    @classmethod
    def _v_instagram(cls, value):
        return _optional_https_url(value, "instagram_url")

    @field_validator("linkedin_url", mode="before")
    @classmethod
    def _v_linkedin(cls, value):
        return _optional_https_url(value, "linkedin_url")

    @field_validator("verified", mode="before")
    @classmethod
    def _v_verified(cls, value):
        return _strict_bool(value, "verified")


class AdminSocietyUpdate(StrictModel):
    name: Optional[str] = None
    slug: Optional[str] = None
    description: Optional[str] = None
    logo_url: Optional[str] = None
    contact_email: Optional[str] = None
    website_url: Optional[str] = None
    instagram_url: Optional[str] = None
    linkedin_url: Optional[str] = None
    verified: Optional[bool] = None

    @field_validator("name", mode="before")
    @classmethod
    def _v_name(cls, value):
        return _strip_required_text(value, "name", 1, 120)

    @field_validator("slug", mode="before")
    @classmethod
    def _v_slug(cls, value):
        return _optional_slug(value)

    @field_validator("description", mode="before")
    @classmethod
    def _v_description(cls, value):
        return _optional_trimmed(value, "description", 2000)

    @field_validator("logo_url", mode="before")
    @classmethod
    def _v_logo(cls, value):
        return _optional_https_url(value, "logo_url")

    @field_validator("contact_email", mode="before")
    @classmethod
    def _v_email(cls, value):
        return _optional_email(value)

    @field_validator("website_url", mode="before")
    @classmethod
    def _v_website(cls, value):
        return _optional_https_url(value, "website_url")

    @field_validator("instagram_url", mode="before")
    @classmethod
    def _v_instagram(cls, value):
        return _optional_https_url(value, "instagram_url")

    @field_validator("linkedin_url", mode="before")
    @classmethod
    def _v_linkedin(cls, value):
        return _optional_https_url(value, "linkedin_url")

    @field_validator("verified", mode="before")
    @classmethod
    def _v_verified(cls, value):
        return _strict_bool(value, "verified")

    @model_validator(mode="after")
    def _require_at_least_one_field(self):
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided.")
        return self


class AdminClaimsQuery(BaseModel):
    model_config = ConfigDict(extra="ignore")

    limit: int = Field(default=20, ge=1, le=50)
    offset: int = Field(default=0, ge=0)
    status: str = "pending"

    @field_validator("status", mode="before")
    @classmethod
    def _v_status(cls, value):
        if value not in ("pending", "approved", "rejected", "all"):
            raise ValueError("status must be one of pending, approved, rejected or all.")
        return value


class AdminClaimDecision(StrictModel):
    decision: str
    role: Optional[str] = None

    @field_validator("decision", mode="before")
    @classmethod
    def _v_decision(cls, value):
        if value not in ("approved", "rejected"):
            raise ValueError("decision must be approved or rejected.")
        return value

    @field_validator("role", mode="before")
    @classmethod
    def _v_role(cls, value):
        if value is None:
            return None
        if value not in SOCIETY_ROLES:
            raise ValueError("role must be one of owner, editor or viewer.")
        return value

    @model_validator(mode="after")
    def _validate_role(self):
        if self.decision == "rejected" and self.role is not None:
            raise ValueError("role can only be set when approving a claim.")
        return self


class AdminEventsQuery(BaseModel):
    model_config = ConfigDict(extra="ignore")

    limit: int = Field(default=20, ge=1, le=50)
    offset: int = Field(default=0, ge=0)
    view: Literal["past", "upcoming", "all"] = "all"


class AdminEventUpdate(StrictModel):
    status: Optional[Literal["draft", "published", "cancelled", "rescheduled", "completed"]] = None
    starts_at: Optional[datetime] = None
    ends_at: Optional[datetime] = None
    all_day: Optional[bool] = None
    timezone: Optional[str] = None
    cancelled_reason: Optional[str] = None
    pinned_update: Optional[str] = None
    capacity: Optional[int] = None
    waitlist_enabled: Optional[bool] = None

    @field_validator("status", mode="before")
    @classmethod
    def _v_status(cls, value):
        if not isinstance(value, str) or value not in TOPIC_STATUSES:
            raise ValueError("status must be one of draft, published, cancelled, rescheduled, completed.")
        return value

    @field_validator("starts_at", mode="before")
    @classmethod
    def _v_starts_at(cls, value):
        return _parse_aware_utc(value, "starts_at")

    @field_validator("ends_at", mode="before")
    @classmethod
    def _v_ends_at(cls, value):
        return _parse_aware_utc(value, "ends_at")

    @field_validator("all_day", mode="before")
    @classmethod
    def _v_all_day(cls, value):
        return _strict_bool(value, "all_day")

    @field_validator("timezone", mode="before")
    @classmethod
    def _v_timezone(cls, value):
        return _validate_timezone_name(value)

    @field_validator("cancelled_reason", mode="before")
    @classmethod
    def _v_cancelled_reason(cls, value):
        return _optional_trimmed(value, "cancelled_reason", 500)

    @field_validator("pinned_update", mode="before")
    @classmethod
    def _v_pinned_update(cls, value):
        return _optional_trimmed(value, "pinned_update", 500)

    @field_validator("capacity", mode="before")
    @classmethod
    def _v_capacity(cls, value):
        return _optional_capacity(value)

    @field_validator("waitlist_enabled", mode="before")
    @classmethod
    def _v_waitlist_enabled(cls, value):
        return _strict_bool(value, "waitlist_enabled")

    @model_validator(mode="after")
    def _require_at_least_one_field(self):
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided.")
        return self


class EventSaveUpdate(StrictModel):
    saved: bool

    @field_validator("saved", mode="before")
    @classmethod
    def _v_saved(cls, value):
        return _strict_bool(value, "saved")


class NotificationReadInput(StrictModel):
    ids: Optional[list[uuid.UUID]] = None
    all: Optional[bool] = None

    @field_validator("all", mode="before")
    @classmethod
    def _v_all(cls, value):
        if value is None:
            return None
        return _strict_bool(value, "all")

    @field_validator("ids", mode="before")
    @classmethod
    def _v_ids(cls, value):
        if value is None:
            return None
        if not isinstance(value, list):
            raise ValueError("ids must be a list of UUIDs.")
        parsed = []
        for item in value:
            parsed.append(_optional_uuid(item, "ids"))
        return parsed

    @model_validator(mode="after")
    def _validate_read(self):
        has_ids = bool(self.ids)
        has_all = self.all is True
        if not has_ids and not has_all:
            raise ValueError("Provide non-empty ids or all: true.")
        return self


class MediaCoverUpdate(StrictModel):
    is_cover: bool

    @field_validator("is_cover", mode="before")
    @classmethod
    def _v_is_cover(cls, value):
        return _strict_bool(value, "is_cover")


class CoHostUpdate(StrictModel):
    society_slug: str

    @field_validator("society_slug", mode="before")
    @classmethod
    def _v_slug(cls, value):
        if not isinstance(value, str):
            raise ValueError("society_slug must be a string.")
        slug = value.strip().lower()
        if not slug or len(slug) > 120 or not SLUG_RE.match(slug):
            raise ValueError("society_slug must be a valid slug.")
        return slug


class CheckinInput(StrictModel):
    code: str

    @field_validator("code", mode="before")
    @classmethod
    def _v_code(cls, value):
        if isinstance(value, bool) or not isinstance(value, (str, int)):
            raise ValueError("code must be six digits.")
        code = str(value).strip()
        if len(code) != 6 or not code.isdigit():
            raise ValueError("code must be six digits.")
        return code


class FeedbackInput(StrictModel):
    rating: int
    comment: Optional[str] = None

    @field_validator("rating", mode="before")
    @classmethod
    def _v_rating(cls, value):
        if type(value) is not int or not 1 <= value <= 5:
            raise ValueError("rating must be an integer between 1 and 5.")
        return value

    @field_validator("comment", mode="before")
    @classmethod
    def _v_comment(cls, value):
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError("comment must be a string.")
        comment = value.strip()
        if comment == "":
            return None
        if len(comment) > 500:
            raise ValueError("comment must be at most 500 characters.")
        return comment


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
