"""iCalendar (RFC 5545) builders shared by topic and society feeds."""

from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from .topics import parse_iso_datetime


def ics_escape(value) -> str:
    text = "" if value is None else str(value)
    text = text.replace("\\", "\\\\")
    text = text.replace(";", "\\;")
    text = text.replace(",", "\\,")
    text = text.replace("\r\n", "\\n").replace("\r", "\\n").replace("\n", "\\n")
    return text


def ics_utc(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def _event_lines(row, now: datetime):
    starts = parse_iso_datetime(row.get("starts_at")) or now
    ends = parse_iso_datetime(row.get("ends_at")) or starts
    tz_name = row.get("timezone") or "Asia/Kolkata"
    try:
        tz = ZoneInfo(tz_name)
    except Exception:
        tz = timezone.utc
    all_day = bool(row.get("all_day", False))
    if all_day:
        start_local = starts.astimezone(tz)
        end_local = ends.astimezone(tz)
        start_date = start_local.date()
        end_date = max(
            end_local.date() + timedelta(days=1),
            start_date + timedelta(days=1),
        )
        dtstart = f"DTSTART;VALUE=DATE:{start_date.strftime('%Y%m%d')}"
        dtend = f"DTEND;VALUE=DATE:{end_date.strftime('%Y%m%d')}"
    else:
        dtstart = f"DTSTART:{ics_utc(starts)}"
        dtend = f"DTEND:{ics_utc(ends)}"
    lines = [
        "BEGIN:VEVENT",
        f"UID:{row.get('id')}@campus-heatmap",
        f"DTSTAMP:{ics_utc(now)}",
        dtstart,
        dtend,
        f"SUMMARY:{ics_escape(row.get('event_name'))}",
        f"DESCRIPTION:{ics_escape(row.get('description'))}",
        f"LOCATION:{ics_escape(row.get('location_name'))}",
    ]
    status = row.get("status") or "published"
    if status == "cancelled":
        lines.append("STATUS:CANCELLED")
    lines.append("END:VEVENT")
    return lines


def build_event_calendar(row, now=None) -> str:
    now = now or datetime.now(timezone.utc)
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Campus Heatmap//Events//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
    ]
    lines.extend(_event_lines(row, now))
    lines.append("END:VCALENDAR")
    return "\r\n".join(lines) + "\r\n"


def build_feed_calendar(rows, calendar_name, now=None) -> str:
    now = now or datetime.now(timezone.utc)
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Campus Heatmap//Events//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
    ]
    if calendar_name:
        lines.append(f"X-WR-CALNAME:{ics_escape(calendar_name)}")
    for row in rows or []:
        if not isinstance(row, dict):
            continue
        lines.extend(_event_lines(row, now))
    lines.append("END:VCALENDAR")
    return "\r\n".join(lines) + "\r\n"
