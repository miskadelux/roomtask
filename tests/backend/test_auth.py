# tests/backend/test_auth.py


def test_admin_login_success(client):
    response = client.post(
        "/api/auth/login",
        json={
            "username": "testadmin",
            "password": "TestAdminPassword123!"
        }
    )
    assert response.status_code == 200
    assert "access_token" in response.json()
    assert response.json()["token_type"] == "bearer"


def test_admin_login_wrong_password(client):
    response = client.post(
        "/api/auth/login",
        json={
            "username": "testadmin",
            "password": "WrongPassword123!"
        }
    )
    assert response.status_code == 401

def test_login_rate_limit_after_five_failed_attempts(client):
    headers = {"X-Real-IP": "198.51.100.77"}
    payload = {
        "username": "testadmin",
        "password": "WrongPassword123!",
    }

    for _ in range(5):
        response = client.post(
            "/api/auth/login",
            json=payload,
            headers=headers,
        )
        assert response.status_code == 401

    response = client.post(
        "/api/auth/login",
        json=payload,
        headers=headers,
    )

    assert response.status_code == 429
    assert response.headers["Retry-After"] == "900"
