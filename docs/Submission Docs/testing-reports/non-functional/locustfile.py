"""Locust load test for non-AI endpoints only (TEST-11).

Hits GET /health, GET /reviews and GET /auth/me. It never calls POST /reviews or the chat
endpoints, so no Gemini/Groq quota is used.

Credentials come from environment variables (never commit them):
    LOAD_TEST_EMAIL, LOAD_TEST_PASSWORD
"""

import os

import requests
from locust import HttpUser, between, events, task

API = "/api/v1"
TOKEN: str | None = None


@events.test_start.add_listener
def login_once(environment, **_kwargs):
    """Log in a single time so every virtual user can share one JWT."""
    global TOKEN
    try:
        resp = requests.post(
            f"{environment.host}{API}/auth/login",
            json={
                "email": os.environ["LOAD_TEST_EMAIL"],
                "password": os.environ["LOAD_TEST_PASSWORD"],
            },
            timeout=30,
        )
        resp.raise_for_status()
        TOKEN = resp.json()["access_token"]
    except Exception as exc:
        print(f"Login failed, aborting load test: {exc}")
        environment.process_exit_code = 1
        environment.runner.quit()


class ApiUser(HttpUser):
    wait_time = between(1, 3)

    @property
    def auth_headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {TOKEN}"}

    @task(3)
    def health(self):
        with self.client.get(f"{API}/health", name="GET /health", catch_response=True) as resp:
            if resp.status_code == 200 and resp.json().get("status") != "healthy":
                resp.failure("health check reported degraded")

    @task(2)
    def list_reviews(self):
        self.client.get(f"{API}/reviews", headers=self.auth_headers, name="GET /reviews")

    @task(1)
    def me(self):
        self.client.get(f"{API}/auth/me", headers=self.auth_headers, name="GET /auth/me")
