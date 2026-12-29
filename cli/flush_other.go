//go:build !linux && !darwin

package main

import "os"

func flush(*os.File) {}
