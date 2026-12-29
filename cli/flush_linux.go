package main

import (
	"os"
	"syscall"
)

const flushQueue = 0x540b

func flush(terminal *os.File) {
	_, _, _ = syscall.Syscall(syscall.SYS_IOCTL, terminal.Fd(), flushQueue, syscall.TCIFLUSH)
}
