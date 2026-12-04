// Command burnbox runs a small web app that drives a GRBL laser (Ortur R2)
// connected over USB, so jobs can be started and watched from anywhere on
// the local network.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/konrad/burnbox/internal/grbl"
	"github.com/konrad/burnbox/internal/server"
)

func main() {
	cfgPath := flag.String("config", "burnbox.json", "config file (created with defaults when missing)")
	sim := flag.Bool("sim", false, "use the simulated laser (also selectable in setup)")
	listen := flag.String("listen", "", "listen address, overrides the config")
	flag.Parse()

	server.Version = version()
	cfg, err := loadConfig(*cfgPath)
	if err != nil {
		log.Fatal(err)
	}
	if *listen != "" {
		cfg.Listen = *listen
	}

	if *sim {
		cfg.SerialPort = grbl.SimPort
	}
	var open grbl.Opener
	if cfg.SerialPort != "" {
		open = grbl.SerialOpener(cfg.SerialPort, cfg.Baud)
	}
	m := grbl.New(open)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	go m.Run(ctx)

	srv := &http.Server{Addr: cfg.Listen, Handler: server.New(cfg, *cfgPath, m).Handler(), ReadHeaderTimeout: 10 * time.Second}
	go func() {
		<-ctx.Done()
		if m.Busy() {
			log.Print("shutting down: stopping the running job")
			m.Stop()
			time.Sleep(time.Second)
		}
		c, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		srv.Shutdown(c)
	}()
	log.Printf("burnbox %s listening on %s", server.Version, cfg.Listen)
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}

func loadConfig(p string) (server.Config, error) {
	cfg := server.DefaultConfig()
	b, err := os.ReadFile(p)
	if errors.Is(err, os.ErrNotExist) {
		cfg.MigratePresets()
		out, _ := json.MarshalIndent(cfg, "", "  ")
		if werr := os.WriteFile(p, append(out, '\n'), 0o644); werr == nil {
			log.Printf("wrote default config to %s", p)
		}
		return cfg, nil
	}
	if err != nil {
		return cfg, err
	}
	err = json.Unmarshal(b, &cfg)
	cfg.MigratePresets()
	cfg.Camera.MigrateCalibration()
	return cfg, err
}
