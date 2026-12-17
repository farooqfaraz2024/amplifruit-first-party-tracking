import os
from pathlib import Path
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")

def flag(name):
    return os.getenv(name, "false").lower() == "true"

def destinations():
    return [name for name in ("amplitude", "bigquery", "sgtm") if flag(name.upper() + "_ENABLED")]

def db_path():
    return os.getenv("EVENT_DB", str(ROOT / "events.db"))

def amplitude_url():
    zone = os.getenv("AMPLITUDE_SERVER_ZONE", "US").upper()
    if zone not in {"US", "EU"}:
        raise ValueError("AMPLITUDE_SERVER_ZONE must be US or EU")
    return "https://api.eu.amplitude.com/2/httpapi" if zone == "EU" else "https://api2.amplitude.com/2/httpapi"
