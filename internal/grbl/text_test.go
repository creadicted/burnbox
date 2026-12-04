package grbl

import "testing"

func TestAlarmAndErrorText(t *testing.T) {
	for in, want := range map[string]string{
		"ALARM:9":  "(homing failed: could not find the limit switch within the search distance)",
		"Alarm:1":  "(hard limit triggered)",
		"ALARM:3":  "(reset while moving, position lost)",
		"ALARM:99": "",
	} {
		if got := alarmText(in); got != want {
			t.Errorf("alarmText(%q) = %q, want %q", in, got, want)
		}
	}
	if got := errorText("error:9"); got != "(locked: home or unlock first)" {
		t.Errorf("errorText: %q", got)
	}
	if errorText("error:999") != "" {
		t.Error("unknown error code got a text")
	}
}

func TestStatusAlarmCode(t *testing.T) {
	m := &Machine{}
	m.parseStatus("<Alarm:9|MPos:0.000,0.000,0.000|FS:0,0>")
	if got := m.st.Alarm; got != "ALARM:9 "+alarmText("9") {
		t.Errorf("alarm = %q", got)
	}
	m.parseStatus("<Idle|MPos:0.000,0.000,0.000|FS:0,0>")
	if m.st.Alarm != "" {
		t.Errorf("alarm not cleared: %q", m.st.Alarm)
	}
}
