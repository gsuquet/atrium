package main

import (
	"os"
	"syscall"
	"unsafe"
)

func flush(terminal *os.File) {
	queue := int32(syscall.TCIFLUSH)
	_, _, _ = syscall.Syscall(syscall.SYS_IOCTL, terminal.Fd(), syscall.TIOCFLUSH, uintptr(unsafe.Pointer(&queue)))
}
