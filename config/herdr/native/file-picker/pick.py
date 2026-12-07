"""Run Vellum in its own terminal and insert the result in the originating pane."""

import json
import os
import re
import shutil
import struct
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Timer


# https://github.com/herdrdev/herdr-core/blob/v0.1.23/schema/README.md
HEADER = struct.Struct("<IBI")
DATA, CLOSE = 0, 2


def frame(channel, kind, payload=b""):
    return HEADER.pack(channel, kind, len(payload)) + payload


def request(method, **params):
    return json.dumps(
        {"jsonrpc": "2.0", "id": 1, "method": method, "params": params}
    ).encode()


def result(payload):
    reply = json.loads(payload)
    if "error" in reply:
        raise RuntimeError(reply["error"]["message"])
    return reply["result"]


def receive(stream):
    header = stream.read(HEADER.size)
    if len(header) != HEADER.size:
        raise RuntimeError("Herdr core disconnected.")
    channel, kind, size = HEADER.unpack(header)
    return channel, kind, stream.read(size)


def hc_binary():
    return shutil.which("hc") or str(Path.home() / ".local/bin/hc")


def insert(address, text, editor=False):
    hc = hc_binary()
    # Reuse the pane's current dimensions so attaching does not reflow it.
    terminal = json.loads(
        subprocess.check_output([hc, "get", "--json", address], timeout=5)
    )
    if editor:
        foreground = terminal.get("foreground") or {}
        if foreground.get("name") not in ("nvim", "neovim"):
            raise RuntimeError("Neovim is no longer in the foreground.")
        # Leave any editor mode, including a :terminal buffer, before running the command.
        text = "\x1c\x0e:" + text + "\r"
    attach = request(
        "terminal.attach", terminal=address, cols=terminal["cols"], rows=terminal["rows"]
    )
    with subprocess.Popen([hc, "connect"], stdin=subprocess.PIPE, stdout=subprocess.PIPE) as core:
        deadline = Timer(5, core.kill)
        deadline.start()
        try:
            core.stdin.write(request("hello", generation=1, framed=True) + b"\n")
            core.stdin.flush()
            result(core.stdout.readline())
            core.stdin.write(frame(0, DATA, attach))
            core.stdin.flush()
            _, _, payload = receive(core.stdout)
            channel = result(payload)["channel"]
            core.stdin.write(frame(channel, DATA, text.encode()) + frame(channel, CLOSE))
            core.stdin.flush()
            while True:
                stream, kind, payload = receive(core.stdout)
                if stream == channel and kind == CLOSE:
                    if payload:
                        raise RuntimeError("The originating terminal closed.")
                    break
        finally:
            deadline.cancel()
            core.terminate()


def choose_pane(vlm, target, palette, candidates):
    machine, _, _ = target.rpartition("/")
    rows = []
    for candidate in candidates:
        source_machine, _, terminal = candidate["terminal"].rpartition("/")
        if source_machine == machine and re.fullmatch(r"t[0-9a-z]+", terminal):
            rows.append({**candidate, "terminal": terminal})
    if not rows:
        raise ValueError("No terminal panes in this tab.")

    # A desktop-launched core may not inherit the user's tool directories.
    env = {**os.environ, "PATH": f"{Path.home()}/.local/bin:{os.environ.get('PATH', '')}"}
    with TemporaryDirectory(prefix="herdr-panes-") as folder:
        config = Path(folder) / "panes.toml"
        config.write_text(palette, encoding="utf-8")
        picker = subprocess.run(
            [vlm, str(config)],
            input=json.dumps(rows).encode(),
            stdout=subprocess.PIPE,
            env=env,
            check=True,
        )
    selected = picker.stdout.decode().strip()
    if not selected:
        return
    if selected not in {row["terminal"] for row in rows}:
        raise ValueError("Vellum returned a terminal outside the picker.")
    insert(target.rpartition("/")[2], f"!`hc read {selected} --lines 160`")


def main():
    if sys.argv[1:2] in (["--insert"], ["--edit"]):
        _, mode, target, text = sys.argv
        if any(ord(char) < 32 or ord(char) == 127 for char in text):
            raise ValueError("Cannot insert text containing terminal control characters.")
        insert(target, text, editor=mode == "--edit")
        return
    vlm = shutil.which("vlm") or str(Path.home() / ".local/share/mise/shims/vlm")
    target = sys.argv[1]
    if len(sys.argv) > 2:
        choose_pane(vlm, target, sys.argv[2], json.loads(sys.argv[3]))
        return
    picker = subprocess.run([vlm, "files"], stdout=subprocess.PIPE, check=True)
    path = picker.stdout.removesuffix(b"\n").decode()
    if not path:
        return
    if any(ord(char) < 32 or ord(char) == 127 for char in path):
        raise ValueError("Cannot insert a path containing terminal control characters.")
    insert(target.rpartition("/")[2], "@" + path)


if __name__ == "__main__":
    main()
