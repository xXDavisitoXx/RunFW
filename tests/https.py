"""Prueba local del binario compilado. No requiere privilegios ni acceso al firewall."""
import http.client
import json
import os
from pathlib import Path
import socket
import ssl
import subprocess
import tempfile
import time
import secrets

binary = Path("target/debug/runfw").resolve()
password = secrets.token_urlsafe(24) + "aZ!"
cookie = csrf = ""
port = 8443


def call(op, status=200, **args):
    global cookie
    ctx = ssl.create_default_context(cafile=str(base / "https.pem"))
    conn = http.client.HTTPSConnection("127.0.0.1", port, context=ctx, timeout=5)
    conn.request("POST", "/api", json.dumps(dict(op=op, **args)),
                 {"Origin": f"https://127.0.0.1:{port}", "X-RunFW": "1",
                  "X-CSRF-Token": csrf, "Cookie": cookie, "Content-Type": "application/json"})
    response = conn.getresponse()
    result = json.loads(response.read())
    assert response.status == status, (op, response.status, result)
    if response.getheader("Set-Cookie"):
        cookie = response.getheader("Set-Cookie").split(";")[0]
    conn.close()
    return result


def launch():
    proc = subprocess.Popen([binary, "editor"], env={**os.environ, "RUNFW_DIR": str(base)})
    for _ in range(100):
        if proc.poll() is not None:
            raise RuntimeError("RunFW no pudo arrancar")
        if (base / "https.pem").exists():
            try:
                call("me")
                return proc
            except OSError:
                pass
        time.sleep(0.05)
    proc.terminate()
    raise RuntimeError("HTTPS no disponible")


with tempfile.TemporaryDirectory() as tmp:
    base = Path(tmp)
    proc = launch()
    try:
        assert call("me")["setup"]
        assert call("me")["hostname"] == Path("/proc/sys/kernel/hostname").read_text().strip()
        call("state", 401)
        code = (base / "activation").read_text()
        credentials = dict(name="admin", password=password, repeat=password)
        call("setup", 400, code="invalid", **credentials)
        call("setup", 400, code=code, language="it", **credentials)
        call("setup", code=code, language="fr", **credentials)
        assert not (base / "activation").exists()
        call("setup", 400, code=code, **credentials)
        call("state", 400)
        profile = call("me")["user"]
        assert profile["language"] == "fr"
        csrf = profile["csrf"]
        state = call("state")
        assert state["sync"] == "editor" and state["active"] is None
        policy = state["staged"]
        assert policy["drop_by_default"] == ["input", "forward"]
        assert state["external"] is None
        web_rule = next(rule for rule in policy["rules"] if rule["id"] == "runfw-web-access")
        assert web_rule["service"] == {"kind": "tcp", "value": str(port)}
        policy["objects"].append({"id":"a","kind":"address","value":"192.0.2.0/24",
                                  "name":"Test","comment":""})
        call("update", version=state["version"], policy=policy)
        version = call("state")["version"]
        call("apply", 400, version=version)
        call("discard", 400, version=version - 1)
        call("add_user", name="reader", role="viewer", password=password, repeat=password)
        call("certificate", 400, cert="wrong", key="wrong")
        with tempfile.TemporaryDirectory() as tmp2:
            other = Path(tmp2)
            subprocess.run(["openssl", "req", "-new", "-x509", "-newkey", "ec",
                           "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "1",
                           "-subj", "/CN=localhost", "-addext", "subjectAltName=IP:127.0.0.1",
                           "-addext", "basicConstraints=CA:FALSE", "-keyout", other / "key",
                           "-out", other / "cert"], check=True)
            fingerprint = call("settings")["fingerprint"]
            call("certificate", cert=(other/"cert").read_text(), key=(other/"key").read_text())
            assert call("settings")["fingerprint"] != fingerprint
        with socket.socket() as test:
            test.bind(("127.0.0.1",0))
            new_port = test.getsockname()[1]
            call("listen", 400, listen={"ip":"127.0.0.1","port":new_port})
            assert call("state")["staged"] == policy
        call("listen", listen={"ip":"127.0.0.1","port":new_port})
        port = new_port
        time.sleep(1)
        call("confirm_listen")
        web_rule["service"]["value"] = str(new_port)
        assert call("state")["staged"] == policy
        version = call("state")["version"]
        call("logout")
        call("login", name="reader", password=password)
        profile = call("me")["user"]
        assert profile["language"] == "es"
        csrf = profile["csrf"]
        call("language", 400, language="it")
        call("language", language="de")
        assert call("me")["user"]["language"] == "de"
        call("settings", 400)
        call("discard", 400, version=version)
        assert call("state")["staged"] == policy
        call("logout")
        call("login", name="admin", password=password)
        profile = call("me")["user"]
        assert profile["language"] == "fr"
        csrf = profile["csrf"]
        call("language", language="en")
        with socket.socket() as test:
            test.bind(("127.0.0.1",0))
            abandoned_port = test.getsockname()[1]
        call("listen", listen={"ip":"127.0.0.1","port":abandoned_port})
        port = abandoned_port
        time.sleep(1)
        assert call("settings")["trial"]
        port = new_port
    finally:
        proc.terminate()
        proc.wait()
    proc = launch()
    try:
        assert not call("me")["setup"]
        call("login", name="ADMIN", password=password)
        profile = call("me")["user"]
        assert profile["language"] == "en"
        csrf = profile["csrf"]
        assert call("state")["staged"] == policy
        call("discard", version=call("state")["version"])
        assert call("history")[0][2] == "discard"
        assert not call("state")["staged"]
        print("HTTPS, onboarding, CSRF, roles, TLS, escucha, persistencia y descarte OK")
    finally:
        proc.terminate()
        proc.wait()
    proc = launch()
    try:
        call("login", name="admin", password=password)
        csrf = call("me")["user"]["csrf"]
        assert call("state")["staged"] is None
    finally:
        proc.terminate()
        proc.wait()
    (base / "editor.db").rename(base / "editor.db.bak")
    port = 8443
    proc = launch()
    try:
        assert not call("me")["setup"]
        call("login", name="admin", password=password)
        csrf = call("me")["user"]["csrf"]
        assert any(rule["id"] == "runfw-web-access" for rule in call("state")["staged"]["rules"])
    finally:
        proc.terminate()
        proc.wait()
