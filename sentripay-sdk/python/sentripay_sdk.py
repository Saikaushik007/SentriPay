"""
SentriPay Python SDK Example — guarded_fetch for x402 autonomous agents.
Usage:
    from sentripay_sdk import guarded_fetch
    resp = guarded_fetch("https://api.example.com/paid", gateway_url="http://localhost:3001", agent_id="agent-alpha-001")
"""

import json
import time
import uuid
from urllib.parse import urlparse
import urllib.request
import urllib.error


class SentriPayBlockedError(RuntimeError):
    pass


class SentriPayFlaggedError(RuntimeError):
    pass


def guarded_fetch(
    url: str,
    gateway_url: str = "http://localhost:3001",
    agent_id: str = "agent-alpha-001",
    api_key: str | None = None,
    idempotency_key: str | None = None,
    wait_for_review: bool = False,
    timeout_s: int = 10,
):
    req = urllib.request.Request(url, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return resp.status, resp.read().decode("utf-8")
    except urllib.error.HTTPError as e:
        if e.code != 402:
            raise
        body = json.loads(e.read().decode("utf-8") or "{}")
        amount = float(body.get("amount") or body.get("price") or 0)
        parsed = urlparse(url)
        idem = idempotency_key or f"sp-py-{uuid.uuid4().hex[:10]}"

        payload = json.dumps({
            "agentId": agent_id,
            "amount": amount,
            "merchant": body.get("merchant") or parsed.hostname,
            "domain": parsed.hostname,
            "endpoint": url,
            "idempotencyKey": idem,
        }).encode("utf-8")

        headers = {"Content-Type": "application/json", "Idempotency-Key": idem}
        if api_key:
            headers["X-API-Key"] = api_key

        intent_req = urllib.request.Request(f"{gateway_url.rstrip('/')}/api/payment-intent", data=payload, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(intent_req, timeout=10) as r:
                decision = json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as ie:
            decision = json.loads(ie.read().decode("utf-8") or "{}")

        if decision.get("status") == "FLAGGED":
            if not wait_for_review:
                raise SentriPayFlaggedError(decision.get("reason", "Flagged for human review"))
            deadline = time.time() + timeout_s
            while time.time() < deadline and decision.get("status") == "FLAGGED":
                time.sleep(0.5)
                with urllib.request.urlopen(f"{gateway_url.rstrip('/')}/api/transactions/{decision['id']}") as pr:
                    decision = json.loads(pr.read().decode("utf-8"))

        if decision.get("status") != "APPROVED":
            raise SentriPayBlockedError(decision.get("reason", "Blocked by SentriPay"))

        retry_req = urllib.request.Request(
            url,
            headers={
                "X-Payment-Proof": decision.get("settlementId") or decision["id"],
                "Idempotency-Key": idem,
            },
            method="GET",
        )
        with urllib.request.urlopen(retry_req, timeout=10) as retry_resp:
            return retry_resp.status, retry_resp.read().decode("utf-8")
