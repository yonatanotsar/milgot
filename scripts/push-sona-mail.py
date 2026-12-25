#!/usr/bin/env python3
"""Sends Sona emails (read by an assistant from the user's mailbox) to the app.

Usage: python3 -I scripts/push-sona-mail.py <messages.json> <user-id>
  messages.json: [{"id", "from", "subject", "date", "body"}, ...]
Needs NEON_PROJECT (the Neon project id). The Neon API key and the database credentials are injected by the
environment's network proxy; nothing secret is read from or written to disk except a 5-minute upload code,
which is deleted when the request finishes.
"""
import hashlib, json, os, secrets, ssl, sys, urllib.request

APP = os.environ.get("APP_URL", "https://milgot.onrender.com")
CA = os.environ.get("SSL_CERT_FILE", "/root/.ccr/ca-bundle.crt")
ctx = ssl.create_default_context(cafile=CA if os.path.exists(CA) else None)


def neon_uri(project):
    url = f"https://console.neon.tech/api/v2/projects/{project}/connection_uri?database_name=neondb&role_name=neondb_owner&pooled=false"
    req = urllib.request.Request(url, headers={"Authorization": "Bearer proxy-injected"})
    return json.load(urllib.request.urlopen(req, context=ctx))["uri"]


def sql(uri, host, query, params):
    req = urllib.request.Request(f"https://{host}/sql", data=json.dumps({"query": query, "params": params}).encode(),
                                 headers={"Neon-Connection-String": uri, "Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req, context=ctx))


def main():
    path, user = sys.argv[1], sys.argv[2]
    messages = json.load(open(path, encoding="utf-8"))
    uri = neon_uri(os.environ["NEON_PROJECT"])
    host = uri.split("@", 1)[1].split("/", 1)[0]
    tok = "mlg_up_" + secrets.token_urlsafe(24)
    h = hashlib.sha256(tok.encode()).hexdigest()
    sql(uri, host, "insert into upload_tokens(user_id, token_hash, expires_at) values ($1,$2, now()+interval '5 minutes')", [user, h])
    try:
        req = urllib.request.Request(f"{APP}/api/studies/mail", data=json.dumps({"messages": messages}).encode(), method="POST",
                                     headers={"Authorization": "Bearer " + tok, "Content-Type": "application/json"})
        print(json.load(urllib.request.urlopen(req, context=ctx, timeout=120)))
    finally:
        sql(uri, host, "delete from upload_tokens where token_hash=$1", [h])


if __name__ == "__main__":
    main()
