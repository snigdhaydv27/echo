"""Fetch the official Qwen2.5 1.5B Instruct Q4_K_M weights in resumable chunks."""
import hashlib
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests

URL = "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf"
SHA256 = "6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e"
SIZE = 1117320736
CHUNK = 16 * 1024 * 1024
DEST = Path(__file__).resolve().parent / "models" / "qwen.gguf"


def download(start):
    end = min(start + CHUNK, SIZE) - 1
    part = DEST.with_suffix(f".{start}.part")
    for attempt in range(6):
        offset = start + (part.stat().st_size if part.exists() else 0)
        if offset == end + 1:
            return part
        try:
            with requests.get(URL, headers={"Range": f"bytes={offset}-{end}"}, stream=True, timeout=25) as response:
                response.raise_for_status()
                if response.headers.get("Content-Range") != f"bytes {offset}-{end}/{SIZE}":
                    raise IOError("Unexpected range from model host")
                with part.open("ab") as out:
                    for chunk in response.iter_content(131072):
                        out.write(chunk)
            if part.stat().st_size == end - start + 1:
                return part
        except requests.RequestException:
            if attempt == 5:
                raise
            time.sleep(attempt + 1)
    raise IOError("Incomplete download. Run again to resume.")


def main():
    DEST.parent.mkdir(exist_ok=True)
    if DEST.exists():
        print(f"Already installed at {DEST}")
        return
    with ThreadPoolExecutor(5) as pool:
        parts = list(pool.map(download, range(0, SIZE, CHUNK)))
    digest = hashlib.sha256()
    temp = DEST.with_suffix(".tmp")
    with temp.open("wb") as out:
        for part in parts:
            data = part.read_bytes()
            digest.update(data)
            out.write(data)
    if digest.hexdigest() != SHA256:
        raise IOError("Model checksum failed. Remove the partial downloads before retrying.")
    temp.replace(DEST)
    for part in parts:
        part.unlink()
    print(f"Verified and installed {DEST}")


if __name__ == "__main__":
    main()
