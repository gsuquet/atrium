package main

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

const fakeSecurity = `#!/bin/sh
kept="$(dirname "$0")/kept"
echo "$*" >>"$(dirname "$0")/seen"
case "$1" in
-i) read -r line; echo "$line" >"$(dirname "$0")/line"; echo "$line" | sed 's/.* -w "\(.*\)"$/\1/' >"$kept" ;;
find-generic-password) [ -f "$kept" ] || exit 44; cat "$kept" ;;
delete-generic-password) [ -f "$kept" ] || exit 44; rm "$kept" ;;
esac
`

const fakeSecretTool = `#!/bin/sh
kept="$(dirname "$0")/kept"
echo "$*" >>"$(dirname "$0")/seen"
case "$1" in
store) cat >"$kept" ;;
lookup) [ -f "$kept" ] || exit 1; cat "$kept" ;;
clear) [ -f "$kept" ] || exit 1; rm "$kept" ;;
esac
`

func keychainWith(t *testing.T, system, tool, script string) (keychain, string) {
	t.Helper()
	folder := t.TempDir()
	path := filepath.Join(folder, tool)
	if err := os.WriteFile(path, []byte(script), 0o700); err != nil {
		t.Fatal(err)
	}
	found := keychainOf(system)
	switch one := found.(type) {
	case macKeychain:
		one.program = path
		return one, folder
	case linuxKeychain:
		one.program = path
		return one, folder
	}
	t.Fatalf("%s has no keychain", system)
	return nil, ""
}

func TestTheKeychainKeepsASecretWithoutShowingItToOtherPrograms(t *testing.T) {
	for system, one := range map[string][2]string{"darwin": {"security", fakeSecurity}, "linux": {"secret-tool", fakeSecretTool}} {
		t.Run(system, func(t *testing.T) {
			keychain, folder := keychainWith(t, system, one[0], one[1])
			const name, secret = "https://atrium.example.com", "a \"secret\"\nwith ' and $HOME"
			if found, err := keychain.read(name); found != "" || err != nil {
				t.Errorf("got %q and %v before anything is kept", found, err)
			}
			if err := keychain.write(name, secret); err != nil {
				t.Fatal(err)
			}
			if found, err := keychain.read(name); found != secret || err != nil {
				t.Errorf("got %q and %v, want %q", found, err, secret)
			}
			kept, _ := os.ReadFile(filepath.Join(folder, "kept"))
			seen, _ := os.ReadFile(filepath.Join(folder, "seen"))
			if strings.Contains(string(seen), strings.TrimSpace(string(kept))) {
				t.Errorf("the arguments of the program hold the secret: %s", seen)
			}
			for range 2 {
				if err := keychain.remove(name); err != nil {
					t.Fatal(err)
				}
			}
			if found, err := keychain.read(name); found != "" || err != nil {
				t.Errorf("got %q and %v after it is removed", found, err)
			}
		})
	}
}

func TestAKeychainThatFailsIsNotAnEmptyOne(t *testing.T) {
	for system, tool := range map[string]string{"darwin": "security", "linux": "secret-tool"} {
		keychain, _ := keychainWith(t, system, tool, "#!/bin/sh\necho it is locked >&2\nexit 1\n")
		_, err := keychain.read("https://atrium.example.com")
		stops(t, err, "it is locked")
		stops(t, keychain.write("https://atrium.example.com", "secret"), "it is locked")
		stops(t, keychain.remove("https://atrium.example.com"), "it is locked")
	}
}

func TestALockedKeychainIsNotAnEmptyOne(t *testing.T) {
	keychain, _ := keychainWith(t, "linux", "secret-tool", "#!/bin/sh\n[ \"$1\" = search ] || exit 1\necho '[/1]'\n")
	_, err := keychain.read("https://atrium.example.com")
	stops(t, err, "is locked")
	stops(t, keychain.remove("https://atrium.example.com"), "is locked")
}

func TestAKeychainThatKeepsSomethingElseIsAFault(t *testing.T) {
	for system, tool := range map[string]string{"darwin": "security", "linux": "secret-tool"} {
		keychain, _ := keychainWith(t, system, tool, "#!/bin/sh\ncat >/dev/null\necho b3RoZXI=\n")
		stops(t, keychain.write("https://atrium.example.com", "secret"), "did not keep")
	}
}

func TestTheMacKeychainCutsNoSecret(t *testing.T) {
	keychain, _ := keychainWith(t, "darwin", "security", fakeSecurity)
	stops(t, keychain.write("https://atrium.example.com", strings.Repeat("a", 4000)), "too long")
}

func TestTwoProgramsNeverChangeTheKeychainAtOnce(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("XDG_CACHE_HOME", t.TempDir())
	inside, most := 0, 0
	var mutex sync.Mutex
	add := func(number int) {
		mutex.Lock()
		defer mutex.Unlock()
		inside += number
		most = max(most, inside)
	}
	var all sync.WaitGroup
	for range 8 {
		all.Go(func() {
			err := keychainOf("linux").alone(func() error {
				add(1)
				time.Sleep(time.Millisecond)
				add(-1)
				return nil
			})
			if err != nil {
				t.Error(err)
			}
		})
	}
	all.Wait()
	if most != 1 {
		t.Errorf("%d were inside at once", most)
	}
}

func TestNobodyWaitsForeverForTheKeychain(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("XDG_CACHE_HOME", t.TempDir())
	silent, _ := keychainWith(t, "linux", "secret-tool", "#!/bin/sh\nexec sleep 20\n")
	hasty := silent.(linuxKeychain)
	hasty.tool.limit, hasty.oneAtATime.limit = 50*time.Millisecond, 50*time.Millisecond
	_, err := hasty.read("https://atrium.example.com")
	stops(t, err, "Unlock it")
	err = hasty.alone(func() error { return hasty.alone(func() error { return nil }) })
	stops(t, err, "Another atrium command")
}

func TestAComputerWithoutAKeychainSaysSo(t *testing.T) {
	for _, keychain := range []keychain{keychainOf("windows"), linuxKeychain{tool: tool{"/nowhere/secret-tool", time.Minute}}, macKeychain{tool: tool{"/nowhere/security", time.Minute}}} {
		_, err := keychain.read("https://atrium.example.com")
		if !errors.Is(err, errNoKeychain) {
			t.Errorf("got %v", err)
		}
		if err := keychain.write("https://atrium.example.com", "secret"); !errors.Is(err, errNoKeychain) {
			t.Errorf("got %v", err)
		}
	}
}
