"""MeowMail backend API tests - covers auth, invitations, connections, letters."""
import os
import pytest
import requests
import uuid

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://letter-box-1.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

ADMIN = ("admin@meowmail.com", "MeowAdmin123!")
ALICE = ("alice@meowmail.com", "AliceCat123!")
BOB = ("bob@meowmail.com", "BobCat123!")


def login(email, password):
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": password}, timeout=30)
    assert r.status_code == 200, f"login failed for {email}: {r.status_code} {r.text}"
    data = r.json()
    return data["access_token"], data["user"]


def hdr(tok):
    return {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}


# --------------------- Auth ---------------------
class TestAuth:
    def test_login_alice(self):
        r = requests.post(f"{API}/auth/login", json={"email": ALICE[0], "password": ALICE[1]}, timeout=30)
        assert r.status_code == 200
        data = r.json()
        assert "access_token" in data
        assert data["token_type"] == "bearer"
        assert data["user"]["email"] == ALICE[0]
        assert data["user"]["role"] == "user"
        assert "_id" not in data["user"]

    def test_login_bad_password(self):
        r = requests.post(f"{API}/auth/login", json={"email": ALICE[0], "password": "wrongwrong"}, timeout=30)
        assert r.status_code == 401

    def test_me_returns_user(self):
        tok, _ = login(*ALICE)
        r = requests.get(f"{API}/auth/me", headers=hdr(tok), timeout=30)
        assert r.status_code == 200
        u = r.json()
        assert u["email"] == ALICE[0]
        assert "_id" not in u

    def test_register_non_admin_forbidden(self):
        tok, _ = login(*ALICE)
        r = requests.post(f"{API}/auth/register", headers=hdr(tok),
                          json={"email": f"test_{uuid.uuid4().hex[:6]}@t.com", "password": "abcd12", "display_name": "T"}, timeout=30)
        assert r.status_code == 403

    def test_register_admin_creates_user(self):
        tok, _ = login(*ADMIN)
        email = f"test_{uuid.uuid4().hex[:8]}@meowmail.com"
        r = requests.post(f"{API}/auth/register", headers=hdr(tok),
                          json={"email": email, "password": "abcd12", "display_name": "TEST User"}, timeout=30)
        assert r.status_code == 201, r.text
        data = r.json()
        assert data["email"] == email
        assert "_id" not in data
        # cleanup - can't delete user via API, leave TEST_ marker

    def test_update_me(self):
        tok, u = login(*ALICE)
        original_name = u["display_name"]
        r = requests.put(f"{API}/auth/me", headers=hdr(tok),
                         json={"display_name": "Alice Test", "avatar_key": "cat_3"}, timeout=30)
        assert r.status_code == 200
        assert r.json()["display_name"] == "Alice Test"
        assert r.json()["avatar_key"] == "cat_3"
        # verify persistence
        r2 = requests.get(f"{API}/auth/me", headers=hdr(tok), timeout=30)
        assert r2.json()["display_name"] == "Alice Test"
        # restore
        requests.put(f"{API}/auth/me", headers=hdr(tok),
                     json={"display_name": original_name, "avatar_key": "cat_1"}, timeout=30)

    def test_change_password_wrong_current(self):
        tok, _ = login(*ALICE)
        r = requests.post(f"{API}/auth/change-password", headers=hdr(tok),
                          json={"current_password": "wrongpass", "new_password": "newpass123"}, timeout=30)
        assert r.status_code == 400


# --------------------- Connections & Invitations ---------------------
class TestConnectionsInvites:
    def test_connections_mine_has_bob(self):
        tok, alice_u = login(*ALICE)
        r = requests.get(f"{API}/connections/mine", headers=hdr(tok), timeout=30)
        assert r.status_code == 200
        conns = r.json()
        assert len(conns) >= 1
        emails = [c["other_user"]["email"] for c in conns]
        assert BOB[0] in emails
        for c in conns:
            assert "_id" not in c
            assert "_id" not in c["other_user"]

    def test_invite_self_accept_rejected(self):
        tok, _ = login(*ALICE)
        r = requests.post(f"{API}/invitations", headers=hdr(tok), timeout=30)
        assert r.status_code == 200
        inv = r.json()
        assert inv["status"] == "pending"
        assert "invitation_code" in inv
        code = inv["invitation_code"]
        # self-accept
        r2 = requests.post(f"{API}/invitations/accept", headers=hdr(tok),
                           json={"invitation_code": code}, timeout=30)
        assert r2.status_code == 400
        # cleanup: cancel
        requests.delete(f"{API}/invitations/{inv['id']}", headers=hdr(tok), timeout=30)

    def test_invite_accept_by_other_user(self):
        # Create a fresh user (via admin) to accept alice's invite
        admin_tok, _ = login(*ADMIN)
        email = f"testinv_{uuid.uuid4().hex[:6]}@meowmail.com"
        password = "testpw123"
        r = requests.post(f"{API}/auth/register", headers=hdr(admin_tok),
                          json={"email": email, "password": password, "display_name": "TEST Invitee"}, timeout=30)
        assert r.status_code == 201

        alice_tok, _ = login(*ALICE)
        inv = requests.post(f"{API}/invitations", headers=hdr(alice_tok), timeout=30).json()

        new_tok, _ = login(email, password)
        r2 = requests.post(f"{API}/invitations/accept", headers=hdr(new_tok),
                           json={"invitation_code": inv["invitation_code"]}, timeout=30)
        assert r2.status_code == 200, r2.text
        assert "connection_id" in r2.json()

    def test_invite_invalid_code(self):
        tok, _ = login(*BOB)
        r = requests.post(f"{API}/invitations/accept", headers=hdr(tok),
                          json={"invitation_code": "NOTREAL9"}, timeout=30)
        assert r.status_code == 404


# --------------------- Letters ---------------------
class TestLetters:
    @pytest.fixture(scope="class")
    def tokens(self):
        atok, au = login(*ALICE)
        btok, bu = login(*BOB)
        return {"alice": (atok, au), "bob": (btok, bu)}

    def test_create_sent_letter_alice_to_bob(self, tokens):
        atok, au = tokens["alice"]
        _, bu = tokens["bob"]
        payload = {
            "recipient_id": bu["id"],
            "title": "TEST Hello Bob",
            "greeting": "Dear Bob",
            "closing_message": "Meow!",
            "signature": "Alice",
            "paper_theme": "paperCream",
            "status": "sent",
            "blocks": [
                {"block_type": "text", "text_content": "Hello from Alice", "block_order": 0}
            ],
        }
        r = requests.post(f"{API}/letters", headers=hdr(atok), json=payload, timeout=30)
        assert r.status_code == 200, r.text
        l = r.json()
        assert l["status"] == "sent"
        assert l["sender_id"] == au["id"]
        assert l["recipient_id"] == bu["id"]
        assert l["sent_at"] is not None
        assert "_id" not in l
        assert len(l["blocks"]) == 1
        pytest.letter_id = l["id"]

    def test_sent_letter_empty_content_rejected(self, tokens):
        atok, _ = tokens["alice"]
        _, bu = tokens["bob"]
        r = requests.post(f"{API}/letters", headers=hdr(atok), json={
            "recipient_id": bu["id"], "title": "empty", "status": "sent", "blocks": []
        }, timeout=30)
        assert r.status_code == 400

    def test_letter_to_unconnected_recipient(self, tokens):
        atok, _ = tokens["alice"]
        # Create a user not connected to alice
        admin_tok, _ = login(*ADMIN)
        email = f"testunc_{uuid.uuid4().hex[:6]}@meowmail.com"
        requests.post(f"{API}/auth/register", headers=hdr(admin_tok),
                      json={"email": email, "password": "pw12345", "display_name": "TEST Unc"}, timeout=30)
        new_tok, new_u = login(email, "pw12345")
        r = requests.post(f"{API}/letters", headers=hdr(atok), json={
            "recipient_id": new_u["id"], "title": "hi", "status": "sent",
            "blocks": [{"block_type": "text", "text_content": "x"}]
        }, timeout=30)
        assert r.status_code == 403

    def test_inbox_bob_contains_letter(self, tokens):
        btok, _ = tokens["bob"]
        r = requests.get(f"{API}/letters/inbox", headers=hdr(btok), timeout=30)
        assert r.status_code == 200
        ids = [l["id"] for l in r.json()]
        assert pytest.letter_id in ids

    def test_sent_alice_contains_letter(self, tokens):
        atok, _ = tokens["alice"]
        r = requests.get(f"{API}/letters/sent", headers=hdr(atok), timeout=30)
        assert r.status_code == 200
        ids = [l["id"] for l in r.json()]
        assert pytest.letter_id in ids

    def test_get_letter_third_party_forbidden(self, tokens):
        # Create third-party
        admin_tok, _ = login(*ADMIN)
        email = f"testtp_{uuid.uuid4().hex[:6]}@meowmail.com"
        requests.post(f"{API}/auth/register", headers=hdr(admin_tok),
                      json={"email": email, "password": "pw12345", "display_name": "TEST TP"}, timeout=30)
        tp_tok, _ = login(email, "pw12345")
        r = requests.get(f"{API}/letters/{pytest.letter_id}", headers=hdr(tp_tok), timeout=30)
        assert r.status_code == 403

    def test_sender_cannot_mark_read(self, tokens):
        atok, _ = tokens["alice"]
        r = requests.post(f"{API}/letters/{pytest.letter_id}/read", headers=hdr(atok), timeout=30)
        assert r.status_code == 403

    def test_recipient_can_mark_read(self, tokens):
        btok, _ = tokens["bob"]
        r = requests.post(f"{API}/letters/{pytest.letter_id}/read", headers=hdr(btok), timeout=30)
        assert r.status_code == 200
        # verify
        g = requests.get(f"{API}/letters/{pytest.letter_id}", headers=hdr(btok), timeout=30).json()
        assert g["read_at"] is not None

    def test_sent_letter_cannot_be_updated(self, tokens):
        atok, _ = tokens["alice"]
        r = requests.put(f"{API}/letters/{pytest.letter_id}", headers=hdr(atok),
                        json={"title": "new title"}, timeout=30)
        assert r.status_code == 400

    def test_sent_letter_cannot_be_deleted(self, tokens):
        atok, _ = tokens["alice"]
        r = requests.delete(f"{API}/letters/{pytest.letter_id}", headers=hdr(atok), timeout=30)
        assert r.status_code == 400

    def test_draft_lifecycle(self, tokens):
        atok, _ = tokens["alice"]
        _, bu = tokens["bob"]
        # create draft
        r = requests.post(f"{API}/letters", headers=hdr(atok), json={
            "recipient_id": bu["id"], "title": "TEST draft", "status": "draft",
            "blocks": [{"block_type": "text", "text_content": "draft body"}]
        }, timeout=30)
        assert r.status_code == 200
        did = r.json()["id"]
        # update draft
        r2 = requests.put(f"{API}/letters/{did}", headers=hdr(atok),
                         json={"title": "TEST draft edited"}, timeout=30)
        assert r2.status_code == 200
        assert r2.json()["title"] == "TEST draft edited"
        # send
        r3 = requests.post(f"{API}/letters/{did}/send", headers=hdr(atok), timeout=30)
        assert r3.status_code == 200
        assert r3.json()["status"] == "sent"
        # send twice
        r4 = requests.post(f"{API}/letters/{did}/send", headers=hdr(atok), timeout=30)
        assert r4.status_code == 400

    def test_draft_delete(self, tokens):
        atok, _ = tokens["alice"]
        _, bu = tokens["bob"]
        r = requests.post(f"{API}/letters", headers=hdr(atok), json={
            "recipient_id": bu["id"], "title": "TEST del", "status": "draft",
            "blocks": []
        }, timeout=30)
        did = r.json()["id"]
        rd = requests.delete(f"{API}/letters/{did}", headers=hdr(atok), timeout=30)
        assert rd.status_code == 200
        g = requests.get(f"{API}/letters/{did}", headers=hdr(atok), timeout=30)
        assert g.status_code == 404
