package main

import (
	"bufio"
	"fmt"
	"os"
	"strings"
	"syscall"
	"testing"
	"unsafe"
)

func openTerminal(t *testing.T) (keyboard, terminal *os.File) {
	t.Helper()
	keyboard, err := os.OpenFile("/dev/ptmx", os.O_RDWR|syscall.O_NOCTTY, 0)
	if err != nil {
		t.Skip("this computer gives no terminal")
	}
	t.Cleanup(func() { _ = keyboard.Close() })
	var number, lock int32
	for request, value := range map[uintptr]*int32{syscall.TIOCSPTLCK: &lock, syscall.TIOCGPTN: &number} {
		if _, _, fault := syscall.Syscall(syscall.SYS_IOCTL, keyboard.Fd(), request, uintptr(unsafe.Pointer(value))); fault != 0 {
			t.Fatal(fault)
		}
	}
	terminal, err = os.OpenFile(fmt.Sprintf("/dev/pts/%d", number), os.O_RDWR|syscall.O_NOCTTY, 0)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = terminal.Close() })
	return keyboard, terminal
}

func TestAHalfTypedWordIsForgottenToo(t *testing.T) {
	keyboard, terminal := openTerminal(t)
	if !isTerminal(terminal) {
		t.Error("does not know a terminal")
	}
	if _, err := keyboard.WriteString("yes"); err != nil {
		t.Fatal(err)
	}
	cliFor("", terminal, terminal, true).forgetWhatWasTyped()
	if _, err := keyboard.WriteString("\n"); err != nil {
		t.Fatal(err)
	}
	line, err := bufio.NewReader(terminal).ReadString('\n')
	if err != nil {
		t.Fatal(err)
	}
	if strings.TrimSpace(line) != "" {
		t.Errorf("still knows %q", line)
	}
}
