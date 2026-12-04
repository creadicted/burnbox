# Build the web UI, then a single binary with the UI embedded.
.PHONY: all ui build pi release dev storybook test test-release dist e2e readme-shot docs docs-dev deploy redeploy url

all: build

ui:
	cd ui && npm ci && npm run build

build: ui
	go build -o burnbox .

# Binaries for notebooks (macOS, Windows, Linux) and the Pi.
release: ui
	GOOS=darwin GOARCH=arm64 CGO_ENABLED=0 go build -o burnbox-darwin-arm64 .
	GOOS=darwin GOARCH=amd64 CGO_ENABLED=0 go build -o burnbox-darwin-amd64 .
	GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -o burnbox-windows-amd64.exe .
	GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -o burnbox-linux-amd64 .
	GOOS=linux GOARCH=arm64 CGO_ENABLED=0 go build -o burnbox-linux-arm64 .

# Archives and .deb packages in dist/ (what the release workflow publishes, minus the Windows installer).
dist: ui
	packaging/build-release.sh

# Raspberry Pi 3/4/5 with a 64-bit OS. Use GOARCH=arm GOARM=7 for 32-bit.
pi: ui
	GOOS=linux GOARCH=arm64 CGO_ENABLED=0 go build -o burnbox-linux-arm64 .

# Backend with the simulator on :8080 plus Vite with hot reload on :5173.
dev:
	go run . -sim & cd ui && npm run dev

# Component library workshop on :6006 (no backend needed).
storybook:
	cd ui && npm run storybook

test:
	go test ./internal/...

# The logic that decides whether a push to main publishes a release.
test-release:
	packaging/release-check.test.sh

# Playwright against the simulator; writes docs screenshots. Needs the UI built (make ui).
e2e:
	cd e2e && npm ci && npx playwright install chromium && npx playwright test

# Refresh the committed README header image (docs/assets/readme-header.png).
readme-shot:
	cd e2e && README_SHOT=1 npx playwright test tests/readme.spec.ts

# Documentation site (VitePress). `make docs` runs e2e first so the screenshots are fresh.
docs: e2e
	cd docs && npm ci && npm run build

docs-dev:
	cd docs && npm install && npm run dev

# Target Pi: an ssh host alias or user@host. Override with `make deploy PI=pi@host`.
PI ?= burnbox

# First-time install: binary, config (only if missing), ffmpeg, systemd unit.
deploy: pi
	scp burnbox-linux-arm64 $(PI):/tmp/burnbox
	scp deploy/burnbox.service $(PI):/tmp/
	scp burnbox.example.json $(PI):/tmp/burnbox.json
	ssh -t $(PI) 'set -e; \
		sudo mkdir -p /opt/burnbox; \
		sudo mv /tmp/burnbox /opt/burnbox/burnbox; \
		[ -f /opt/burnbox/burnbox.json ] || sudo mv /tmp/burnbox.json /opt/burnbox/burnbox.json; \
		rm -f /tmp/burnbox.json; \
		sudo chown -R pi /opt/burnbox; \
		sudo apt-get install -y ffmpeg; \
		sudo mv /tmp/burnbox.service /etc/systemd/system/burnbox.service; \
		sudo systemctl daemon-reload; \
		sudo systemctl enable burnbox; \
		sudo systemctl restart burnbox; \
		systemctl --no-pager status burnbox'
	@$(MAKE) --no-print-directory url

# Update only the binary on a Pi that already ran `make deploy`.
redeploy: pi
	scp burnbox-linux-arm64 $(PI):/tmp/burnbox
	ssh -t $(PI) 'set -e; \
		sudo systemctl stop burnbox; \
		sudo mv /tmp/burnbox /opt/burnbox/burnbox; \
		sudo chown pi /opt/burnbox/burnbox; \
		sudo systemctl start burnbox; \
		systemctl --no-pager status burnbox'
	@$(MAKE) --no-print-directory url

# Print the UI url (Pi's IP and the config's listen port).
url:
	@ssh $(PI) 'port=$$(grep listen /opt/burnbox/burnbox.json | sed "s/.*:\([0-9]*\)\".*/\1/"); echo; echo "Burnbox is running at http://$$(hostname -I | cut -d" " -f1):$${port:-8080}"'
