#!/usr/bin/env python3
"""Two-player test (2026-12-02): give each new virtual input device to the seat whose Sunshine
created it, and disable it on the other seat's X server.

Both Sunshine copies create identical devices (same names and ids), and both X servers add every
input device. But each virtual device costs its creator one open file on /dev/uhid or /dev/uinput,
so when a device appears, the Sunshine whose count of those files just went up is its owner.
Every decision is logged to /var/log/gamezone-seat-router.log."""
import os, re, subprocess, time

SEATS = {"player": ":0", "player2": ":2"}          # Sunshine's Linux user -> its X display
DEV_FILES = ("/dev/uhid", "/dev/uinput")
LOG = open("/var/log/gamezone-seat-router.log", "a", buffering=1)


def log(*a):
    LOG.write(time.strftime("%H:%M:%S ") + " ".join(str(x) for x in a) + "\n")


def sunshine_pid(user):
    r = subprocess.run(["pgrep", "-u", user, "-x", "sunshine"], capture_output=True, text=True)
    return r.stdout.split()[0] if r.stdout.split() else None


def device_files(pid):
    n = 0
    try:
        for fd in os.listdir(f"/proc/{pid}/fd"):
            try:
                if os.readlink(f"/proc/{pid}/fd/{fd}") in DEV_FILES:
                    n += 1
            except OSError:
                pass
    except OSError:
        pass
    return n


def input_devices():
    """{event node: name} for every input device (from /proc/bus/input/devices)."""
    out, name = {}, ""
    for line in open("/proc/bus/input/devices"):
        if line.startswith("N: Name="):
            name = line.split("=", 1)[1].strip().strip('"')
        elif line.startswith("H: Handlers="):
            m = re.search(r"\b(event\d+)\b", line)
            if m:
                out["/dev/input/" + m.group(1)] = name
    return out


def xinput_id(display, node):
    """The X server's device id for an event node, or None."""
    env = dict(os.environ, DISPLAY=display)
    ids = subprocess.run(["xinput", "list", "--id-only"], capture_output=True, text=True, env=env).stdout.split()
    for i in ids:
        props = subprocess.run(["xinput", "list-props", i], capture_output=True, text=True, env=env).stdout
        if f'"{node}"' in props:
            return i
    return None


def snapshot():
    """{user: (sunshine pid, its open device files)}"""
    out = {}
    for u in SEATS:
        pid = sunshine_pid(u)
        out[u] = (pid, device_files(pid) if pid else 0)
    return out


def growth(before, after):
    # A restarted Sunshine is a new process: count its device files from zero.
    return {u: after[u][1] - (before[u][1] if before[u][0] == after[u][0] else 0) for u in SEATS}


def enforce(owners):
    """Every known device stays disabled on the other seats' X servers (also after an X restart)."""
    for node, owner in list(owners.items()):
        if not os.path.exists(node):
            owners.pop(node, None)
            continue
        for user, display in SEATS.items():
            if user == owner:
                continue
            xid = xinput_id(display, node)
            if not xid:
                continue
            env = dict(os.environ, DISPLAY=display)
            props = subprocess.run(["xinput", "list-props", xid], capture_output=True, text=True, env=env).stdout
            if re.search(r"Device Enabled \(\d+\):\s*1", props):
                subprocess.run(["xinput", "disable", xid], env=env)
                log("enforce:", node, "of seat", owner, "disabled on", display, "as id", xid)


def main():
    known = set(input_devices())
    counts = snapshot()
    owners, last_enforce = {}, 0.0
    log("started; seats", SEATS, "device files", counts)
    while True:
        time.sleep(0.25)
        if time.time() - last_enforce > 2:
            enforce(owners)
            last_enforce = time.time()
        now = input_devices()
        new = [n for n in now if n not in known]
        if not new:
            counts = snapshot()
            known = set(now)
            continue
        fresh = snapshot()
        g = growth(counts, fresh)
        grew = [u for u in SEATS if g[u] > 0]
        owner = grew[0] if len(grew) == 1 else None
        for node in new:
            if owner is None:
                log("UNSURE", node, now[node], "growth", g, "- left on both seats")
                continue
            owners[node] = owner
            time.sleep(0.5)  # let the X servers add it first
            for user, display in SEATS.items():
                if user == owner:
                    continue
                xid = xinput_id(display, node)
                if xid:
                    subprocess.run(["xinput", "disable", xid], env=dict(os.environ, DISPLAY=display))
                log("device", node, repr(now[node]), "-> seat", owner, "| disabled on", display, "as id", xid)
        counts, known = fresh, set(input_devices())


if __name__ == "__main__":
    main()
