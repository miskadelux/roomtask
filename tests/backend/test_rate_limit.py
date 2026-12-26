def test_rate_limit_blocks_after_limit(client):
    from app.database import SessionLocal
    from app.rate_limit import consume_rate_limit

    with SessionLocal() as db:
        key = "test-rate-limit-basic"

        assert consume_rate_limit(db, key, limit=2, window_seconds=900) is True
        assert consume_rate_limit(db, key, limit=2, window_seconds=900) is True
        assert consume_rate_limit(db, key, limit=2, window_seconds=900) is False
