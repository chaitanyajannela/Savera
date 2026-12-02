from __future__ import annotations

import pytest
from httpx import AsyncClient


async def _register_verified_user(
    client: AsyncClient,
    email: str,
    username: str,
    display_name: str,
    native_language: str,
    preferred_translation_language: str,
) -> tuple[dict, dict[str, str]]:
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "username": username,
            "password": "Password123",
            "display_name": display_name,
            "country": "Indonesia" if native_language == "id" else "United States",
            "native_language": native_language,
            "preferred_translation_language": preferred_translation_language,
        },
    )
    assert reg.status_code == 201, reg.text
    data = reg.json()
    headers = {"Authorization": f"Bearer {data['tokens']['access_token']}"}
    return data["user"], headers


@pytest.mark.asyncio
async def test_contacts_friend_requests_block_report_and_notifications(
    client: AsyncClient,
) -> None:
    user_a, headers_a = await _register_verified_user(
        client, "alice_c@example.com", "alice_c", "Alice", "en", "id"
    )
    user_b, headers_b = await _register_verified_user(
        client, "budi_c@example.com", "budi_c", "Budi", "id", "en"
    )
    _user_c, headers_c = await _register_verified_user(
        client, "charlie_c@example.com", "charlie_c", "Charlie", "en", "id"
    )

    # 1. Send friend request A -> B
    req_resp = await client.post(
        "/api/v1/contacts/requests",
        headers=headers_a,
        json={"receiver_user_id": user_b["id"], "note": "Let's practice Indonesian!"},
    )
    assert req_resp.status_code == 201, req_resp.text
    req_id = req_resp.json()["id"]
    assert req_resp.json()["status"] == "pending"

    # B receives in-app notification & sees incoming request
    notif_b = await client.get("/api/v1/notifications", headers=headers_b)
    assert notif_b.status_code == 200
    assert notif_b.json()["total"] == 1
    assert notif_b.json()["items"][0]["is_read"] is False

    overview_b = await client.get("/api/v1/contacts", headers=headers_b)
    assert overview_b.status_code == 200
    assert len(overview_b.json()["incoming_requests"]) == 1

    # 2. B accepts request -> canonical friendship established & unread notification marked read
    accept_resp = await client.post(
        f"/api/v1/contacts/requests/{req_id}/accept", headers=headers_b
    )
    assert accept_resp.status_code == 200
    assert accept_resp.json()["status"] == "accepted"

    mark_read = await client.post(
        "/api/v1/notifications/read", headers=headers_b, json={}
    )
    assert mark_read.status_code == 200
    notif_after = await client.get("/api/v1/notifications", headers=headers_b)
    assert notif_after.json()["items"][0]["is_read"] is True

    overview_a = await client.get("/api/v1/contacts", headers=headers_a)
    assert [f["username"] for f in overview_a.json()["friends"]] == ["budi_c"]

    # 3. C sends request to A and cancels it; B tries duplicate -> conflict
    dup_resp = await client.post(
        "/api/v1/contacts/requests",
        headers=headers_b,
        json={"receiver_user_id": user_a["id"]},
    )
    assert dup_resp.status_code == 409

    c_req = await client.post(
        "/api/v1/contacts/requests",
        headers=headers_c,
        json={"receiver_user_id": user_a["id"]},
    )
    c_req_id = c_req.json()["id"]
    cancel_resp = await client.post(
        f"/api/v1/contacts/requests/{c_req_id}/cancel", headers=headers_c
    )
    assert cancel_resp.status_code == 200
    assert cancel_resp.json()["status"] == "cancelled"

    # 4. Block removes friendship and blocks invites/calls; report succeeds; unblock cleans block list
    block_resp = await client.post(
        "/api/v1/contacts/block",
        headers=headers_a,
        json={"user_id": user_b["id"], "reason": "Test block"},
    )
    assert block_resp.status_code == 200

    blocked_req = await client.post(
        "/api/v1/contacts/requests",
        headers=headers_b,
        json={"receiver_user_id": user_a["id"]},
    )
    assert blocked_req.status_code == 403

    report_resp = await client.post(
        "/api/v1/contacts/reports",
        headers=headers_a,
        json={"reported_user_id": user_b["id"], "category": "spam", "details": "Test"},
    )
    assert report_resp.status_code == 201

    unblock_resp = await client.delete(
        f"/api/v1/contacts/block/{user_b['id']}", headers=headers_a
    )
    assert unblock_resp.status_code == 200
    assert (await client.get("/api/v1/contacts", headers=headers_a)).json()["blocked_users"] == []
