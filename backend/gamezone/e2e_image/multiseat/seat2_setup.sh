#!/bin/bash
# Two-player test (2026-12-02): a second seat on the same GPU next to the kiosk's seat 1.
# Seat 2 = user player2, X display :2 on the same NVIDIA GPU, its own PulseAudio, its own Sunshine
# on base port 48089 (48084, 48089, 48090 web UI, 48098-48100, 48110). Input is split between the
# seats by gamezone-seat-router.py. Test only; not part of the image.
set -u
P=player2
id $P >/dev/null 2>&1 || useradd -m -s /bin/bash $P
for g in input video audio render; do getent group $g >/dev/null && usermod -aG $g $P; done
PUID=$(id -u $P)
mkdir -p /run/user/$PUID && chown $P: /run/user/$PUID && chmod 700 /run/user/$PUID

# Seat 2 display: same GPU, same generated config as seat 1.
cp /etc/X11/xorg.conf /etc/X11/xorg.seat2.conf
pkill -f "^Xorg :2 " 2>/dev/null; sleep 1
(setsid Xorg :2 -config /etc/X11/xorg.seat2.conf -noreset -nolisten tcp -ac +extension GLX -sharevts -novtswitch vt8 > /var/log/gamezone-xorg2.out 2>&1 &)
for i in $(seq 1 20); do DISPLAY=:2 xdpyinfo >/dev/null 2>&1 && break; sleep 1; done
OUT=$(DISPLAY=:2 xrandr --query | awk '/ connected/{print $1; exit}')
DISPLAY=:2 xrandr --output "$OUT" --mode 1920x1080 --rate 60 2>/dev/null
DISPLAY=:2 nvidia-settings -a AllowFlipping=0 >/dev/null 2>&1

# Seat 2 Sunshine: copy seat 1's apps, own name and ports.
S=/home/$P/.config/sunshine
mkdir -p $S /home/$P/.config/openbox
cp /home/player/.config/openbox/rc.xml /home/$P/.config/openbox/
sed 's/"\/usr\/local\/bin\/gamezone-refresh start"/"true"/; s/"\/usr\/local\/bin\/gamezone-refresh stop"/"true"/' /home/player/.config/sunshine/apps.json > $S/apps.json
cat > $S/sunshine.conf <<EOF
sunshine_name = Gamezone seat 2
capture = x11
encoder = nvenc
origin_web_ui_allowed = pc
min_log_level = info
system_tray = disabled
port = 48089
EOF
chown -R $P: /home/$P/.config
SPASS=$(head -c 32 /dev/urandom | base64 | tr -dc A-Za-z0-9 | head -c 20)
runuser -u $P -- env HOME=/home/$P sunshine $S/sunshine.conf --creds gzseat2 "$SPASS" >/dev/null 2>&1
printf 'SUNSHINE_USER=gzseat2\nSUNSHINE_PASS=%s\n' "$SPASS" > /root/seat2-secrets; chmod 600 /root/seat2-secrets

pkill -u $P -x sunshine 2>/dev/null; sleep 1
runuser -u $P -- env -i DISPLAY=:2 HOME=/home/$P USER=$P XDG_RUNTIME_DIR=/run/user/$PUID PATH=/usr/local/bin:/usr/bin:/bin:/usr/games \
  setsid dbus-run-session -- bash -c 'cd ~; pulseaudio --start --exit-idle-time=-1; openbox --config-file ~/.config/openbox/rc.xml & exec sunshine ~/.config/sunshine/sunshine.conf > /tmp/sunshine-seat2.log 2>&1' >/dev/null 2>&1 &
sleep 12

# Both seats' ports through the tunnel.
iptables -C INPUT -i wg0 -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -i wg0 -j ACCEPT
echo "seat2 X: $(DISPLAY=:2 glxinfo -B 2>/dev/null | grep -o 'Tesla T4' | head -1)"
pgrep -u $P -x sunshine >/dev/null && echo SEAT2_SUNSHINE_UP || { echo SEAT2_SUNSHINE_DOWN; tail -5 /tmp/sunshine-seat2.log; }
ss -lntup | grep sunshine | awk '{print $1, $5}' | sort -u
