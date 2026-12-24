"""Create backend/.env from .env.example with new random keys. Never overwrites an existing file."""

import base64
import secrets
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / ".env"

if TARGET.exists():
    raise SystemExit(".env already exists; its keys are needed to read stored data, so it was kept.")
lines = []
for line in (ROOT / ".env.example").read_text(encoding="utf-8").splitlines():
    name = line.partition("=")[0]
    if name.endswith("_KEY_BASE64"):
        line = f"{name}={base64.b64encode(secrets.token_bytes(32)).decode()}"
    elif name == "POSTGRES_PASSWORD":
        line = f"{name}={secrets.token_hex(24)}"
    lines.append(line)
with TARGET.open("x", encoding="utf-8", newline="\n") as file:
    file.write("\n".join(lines) + "\n")
print("Created .env with new keys. Keep a private copy: lost keys make stored data unreadable.")
