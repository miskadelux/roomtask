import hashlib
from datetime import datetime, timezone

from sqlalchemy import case
from sqlalchemy.dialects.mysql import insert as mysql_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session

from .models import RateLimitBucket


def consume_rate_limit(
    db: Session,
    bucket_key: str,
    limit: int,
    window_seconds: int,
) -> bool:
    """Atomically register an attempt and check whether the limit is exceeded."""
    now = datetime.now(timezone.utc)
    window_timestamp = int(now.timestamp()) // window_seconds * window_seconds
    window_start = datetime.fromtimestamp(
        window_timestamp, timezone.utc
    ).replace(tzinfo=None)

    table = RateLimitBucket.__table__
    values = {
        "bucket_key": bucket_key,
        "window_start": window_start,
        "count": 1,
    }

    dialect = db.get_bind().dialect.name

    if dialect == "sqlite":
        statement = sqlite_insert(table).values(**values)
        statement = statement.on_conflict_do_update(
            index_elements=[table.c.bucket_key],
            set_={
                "count": case(
                    (
                        table.c.window_start == statement.excluded.window_start,
                        table.c.count + 1,
                    ),
                    else_=1,
                ),
                "window_start": statement.excluded.window_start,
            },
        )
    elif dialect == "mysql":
        statement = mysql_insert(table).values(**values)
        statement = statement.on_duplicate_key_update(
            [
                (
                    "count",
                    case(
                        (
                            table.c.window_start == statement.inserted.window_start,
                            table.c.count + 1,
                        ),
                        else_=1,
                    ),
                ),
                ("window_start", statement.inserted.window_start),
            ]
        )
    else:
        raise RuntimeError(f"Unsupported database dialect: {dialect}")

    db.execute(statement)
    db.commit()

    bucket = db.get(RateLimitBucket, bucket_key)
    return bucket is not None and bucket.count <= limit

def get_client_ip(request) -> str:
    """Get the client IP forwarded by the trusted Nginx reverse proxy."""
    forwarded_ip = request.headers.get("X-Real-IP", "").strip()
    if forwarded_ip:
        return forwarded_ip[:64]

    if request.client:
        return request.client.host[:64]

    return "unknown"


def make_bucket_key(scope: str, identifier: str) -> str:
    """Hash rate-limit identifiers before storing them in the database."""
    value = f"{scope}:{identifier}".encode("utf-8")
    return hashlib.sha256(value).hexdigest()

def is_rate_limited(
    db: Session,
    bucket_key: str,
    limit: int,
    window_seconds: int,
) -> bool:
    """Check the current fixed-window counter without consuming an attempt."""
    now = datetime.now(timezone.utc)
    window_timestamp = int(now.timestamp()) // window_seconds * window_seconds
    window_start = datetime.fromtimestamp(
        window_timestamp, timezone.utc
    ).replace(tzinfo=None)

    bucket = db.get(RateLimitBucket, bucket_key)

    return (
        bucket is not None
        and bucket.window_start == window_start
        and bucket.count >= limit
    )
