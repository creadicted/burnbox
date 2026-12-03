# Install

Pick the latest build from the [Releases page](https://github.com/creadicted/burnbox/releases). Every download is listed in `SHA256SUMS`.

## Raspberry Pi

Burnbox runs well on a Raspberry Pi 3, 4 or 5 next to the laser, and you control it from any browser on your network.

### 1. Prepare the Pi

1. Flash **Raspberry Pi OS Lite (64-bit)** with the Raspberry Pi Imager. In the settings (gear icon) set a hostname such as `burnbox`, create a user and password, enable **SSH** and enter your Wi-Fi if you don't use a cable.
2. Boot the Pi, then connect from your computer:
   ```sh
   ssh <user>@burnbox.local
   ```

::: warning 64-bit only
Burnbox is built for 64-bit systems. `uname -m` must print `aarch64`. On a 32-bit image (`armv7l`) re-flash the 64-bit version.
:::

### 2. Install

```sh
curl -fsSL https://raw.githubusercontent.com/creadicted/burnbox/main/install.sh | sudo sh
```

The script picks the right package for your CPU, checks its SHA256 checksum, installs it with `apt` and starts the service. When it finishes it prints the address, for example `http://192.168.1.50:8080`.

Prefer to do it by hand? Download `burnbox_<version>_arm64.deb` from the Releases page and run:

```sh
sudo apt install ./burnbox_<version>_arm64.deb
```

### 3. Connect the laser

1. Plug the laser into the Pi with its USB cable and switch it on.
2. Open `http://burnbox.local:8080` in a browser (or the address the installer printed).
3. In the **Machine** sheet pick the serial port, then check the controller checks. See [Machine](/machine).

### Everyday use

The service starts on boot and restarts if it crashes.

```sh
systemctl status burnbox        # is it running?
journalctl -u burnbox -f        # live log
sudo systemctl restart burnbox
```

| What | Where |
| --- | --- |
| Program | `/usr/bin/burnbox` |
| Settings (written by the Machine sheet) | `/var/lib/burnbox/burnbox.json` |
| Service | `/lib/systemd/system/burnbox.service` |

The service runs as its own `burnbox` user, which is in the `dialout` (serial port) and `video` (camera) groups.

**USB camera:** the package recommends `ffmpeg`, which `apt` installs by default. If it is missing, run `sudo apt install ffmpeg`, then choose the camera in the Machine sheet.

**Change the port:** edit `"listen"` in `/var/lib/burnbox/burnbox.json` and restart the service.

### Update

Run the install command again. It installs the newest release and keeps your settings. To pin a version:

```sh
curl -fsSL https://raw.githubusercontent.com/creadicted/burnbox/main/install.sh | sudo BURNBOX_VERSION=0.2.0 sh
```

### Uninstall

```sh
sudo apt remove burnbox     # keeps your settings
sudo apt purge burnbox      # removes settings and the service user too
```

### Troubleshooting

- **The page doesn't load:** `systemctl status burnbox`; the log shows the port. Try the Pi's IP address instead of `burnbox.local`.
- **No serial port listed:** check the cable, then `ls /dev/ttyUSB* /dev/ttyACM*`. The service user must be in `dialout`: `id burnbox`.
- **"permission denied" on the port after the first install:** `sudo systemctl restart burnbox`.

## Windows

1. Download `burnbox-<version>-windows-amd64-setup.exe` and run it.
2. Windows SmartScreen may warn about an unknown publisher because the installer isn't code signed. Choose **More info**, then **Run anyway**.
3. Start **Burnbox** from the Start menu. It opens your browser at `http://localhost:8080` and runs the server in a console window; close that window to stop Burnbox. The installer can also start it when you sign in.
4. Allow Burnbox through the firewall for **private networks** if you want to use it from your phone.

Settings live in `%APPDATA%\Burnbox\burnbox.json` and survive updates. If the laser doesn't show up as a port, install the CH340 USB driver.

## macOS and other Linux

Download the archive for your system (`darwin-arm64` for Apple Silicon, `darwin-amd64` for Intel Macs, `linux-amd64`, `linux-arm64`), unpack it and run `./burnbox`. Open `http://localhost:8080`.

On macOS the first start is blocked as the app is not notarised. Allow it in **System Settings → Privacy & Security**, or run:

```sh
xattr -d com.apple.quarantine ./burnbox
```

USB camera streaming needs Linux; use a network camera URL elsewhere.

## Build from source

See the README: `make build` gives a single binary, `make dist` builds the archives and `.deb` packages, and `make deploy PI=user@host` installs a development build over ssh into `/opt/burnbox`.
