#!/bin/bash
# Two-player test (2026-12-02): run seat 2 (user player2) with its own /tmp and /dev/shm.
# Steam assumes it is the only Steam on the machine (/tmp/steam, shared memory), so a second
# Steam under another user breaks ("Steam must be running or updated to play"). A private mount
# namespace gives seat 2 its own /tmp and /dev/shm; the X socket directory is bound back in so
# seat 2's programs still reach display :2.
set -u
P=player2; PUID=$(id -u $P)
pkill -u $P -x sunshine; pkill -u $P -x steam; sleep 2; pkill -9 -u $P -x steamwebhelper 2>/dev/null
mkdir -p /run/gz-x11 && mountpoint -q /run/gz-x11 || mount --bind /tmp/.X11-unix /run/gz-x11
setsid unshare --mount --propagation private bash -c "
  mount -t tmpfs -o mode=1777 tmpfs /tmp
  mkdir -p /tmp/.X11-unix && mount --bind /run/gz-x11 /tmp/.X11-unix
  mount -t tmpfs -o mode=1777 tmpfs /dev/shm
  exec runuser -u $P -- env -i DISPLAY=:2 HOME=/home/$P USER=$P XDG_RUNTIME_DIR=/run/user/$PUID PATH=/usr/local/bin:/usr/bin:/bin:/usr/games \
    dbus-run-session -- bash -c 'cd ~; pulseaudio --start --exit-idle-time=-1; exec sunshine ~/.config/sunshine/sunshine.conf > /home/$P/sunshine-seat2.log 2>&1'
" >/dev/null 2>&1 &
sleep 12
pgrep -u $P -x sunshine >/dev/null && echo SEAT2_SUNSHINE_UP || { echo SEAT2_SUNSHINE_DOWN; tail -5 /home/$P/sunshine-seat2.log; }
S=$(pgrep -u $P -x sunshine | head -1)
echo "seat2 /tmp is private: $( [ "$(stat -L -c %i /proc/$S/root/tmp)" != "$(stat -c %i /tmp)" ] && echo yes || echo no)"
nsenter -t "$S" -m ls -la /tmp | grep -E "X11|steam" | awk '{print $1, $3, $9}'
