package server

import "testing"

func TestNewSeedsAreAddedOnceToExistingConfigs(t *testing.T) {
	c := DefaultConfig()
	c.MigratePresets()
	if c.presetIndex("Plywood 4 mm") != 1 || c.SeedVersion != seedVersion {
		t.Fatalf("fresh config: %v", c.SeedVersion)
	}

	// An older config without the 4 mm seed gets it right after Plywood 3 mm.
	old := DefaultConfig()
	old.Presets = SeedPresets()
	old.Presets = append(old.Presets[:1], old.Presets[2:]...) // drop 4 mm
	old.SeedVersion = 0
	old.MigratePresets()
	if i := old.presetIndex("Plywood 4 mm"); i != 1 {
		t.Fatalf("4 mm at %d", i)
	}

	// Deleted by the user after the seed was offered: it stays deleted.
	old.Presets = append(old.Presets[:1], old.Presets[2:]...)
	old.MigratePresets()
	if old.presetIndex("Plywood 4 mm") >= 0 {
		t.Fatal("deleted seed came back")
	}
}
