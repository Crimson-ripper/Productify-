# Two players on one GPU (test tools, 2026-12-02)

Tested on an E2E T4 VM made from the Gamezone image: two players streamed at the same time,
each with its own Steam (or Heroic), and each player's input reached only their own screen.

- `seat2_setup.sh`: seat 2 next to the kiosk's seat 1. User `player2`, X display `:2` on the same
  NVIDIA GPU, its own PulseAudio, its own Sunshine on base port 48089 (48084, 48089, 48090 web UI,
  48098-48100, 48110). PG Connect pairs with it as `10.77.0.1:48089`.
- `seat2_private_tmp.sh`: runs seat 2 with a private `/tmp` and `/dev/shm`. Steam assumes it is the
  only Steam on the machine (`/tmp/steam`, shared memory); without this, games on seat 2 failed
  with "Steam must be running or updated to play".
- `gamezone-seat-router.py`: Sunshine's virtual input devices are identical for every copy (same
  names and ids, from libvirtualhid). Each device costs its creator one open file on `/dev/uhid`
  or `/dev/uinput`, so when a device appears, the Sunshine whose count went up owns it; the router
  disables it on the other seats' X servers and re-applies that every 2 s (also after an X restart).

Device-level check (evemu-event into each player's mouse): player 2's mouse moved only seat 2's
pointer (+196 px), player 1's only seat 1's.

Not production-ready: seats are started by hand; the backend's join flow only knows the default
ports (seat 1); per-player isolation beyond /tmp and /dev/shm (files, processes) needs containers.
Wolf (games-on-whales) does this natively but failed on the T4 (its Wayland compositor never
started); re-test on an L40S/A40.
